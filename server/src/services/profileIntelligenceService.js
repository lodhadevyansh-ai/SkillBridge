import { normalizeSkill as legacyNormalizeKey } from '../utils/skillMatcher.js'
import { inferPrimaryDomain } from './domainInferenceService.js'

export const ALLOWED_SKILL_CATEGORIES = [
  'Frontend',
  'Backend',
  'Full Stack',
  'Cloud and DevOps',
  'Data and Analytics',
  'AI and Machine Learning',
  'Database',
  'Design',
  'Product and Management',
  'Soft Skills',
  'Other',
]

export const ALLOWED_SKILL_SOURCES = ['manual', 'parsed', 'project']
export const ALLOWED_PROFICIENCY_LEVELS = ['beginner', 'intermediate', 'advanced', 'expert', 'unknown']

/**
 * Compatibility taxonomy metadata layered over skillMatcher.js's existing SYNONYM_MAP.
 * Designed so Phase 2.3's MongoDB-backed skillTaxonomyService can be injected via `taxonomyAdapter`
 * without duplicating taxonomy infrastructure or breaking existing callers.
 */
const CANONICAL_METADATA = {
  react: { canonicalName: 'React', category: 'Frontend' },
  nextjs: { canonicalName: 'Next.js', category: 'Frontend' },
  vue: { canonicalName: 'Vue.js', category: 'Frontend' },
  angular: { canonicalName: 'Angular', category: 'Frontend' },
  javascript: { canonicalName: 'JavaScript', category: 'Frontend' },
  typescript: { canonicalName: 'TypeScript', category: 'Frontend' },
  html: { canonicalName: 'HTML', category: 'Frontend' },
  css: { canonicalName: 'CSS', category: 'Frontend' },
  tailwindcss: { canonicalName: 'Tailwind CSS', category: 'Frontend' },
  nodejs: { canonicalName: 'Node.js', category: 'Backend' },
  express: { canonicalName: 'Express', category: 'Backend' },
  'rest apis': { canonicalName: 'REST APIs', category: 'Backend' },
  graphql: { canonicalName: 'GraphQL', category: 'Backend' },
  java: { canonicalName: 'Java', category: 'Backend' },
  python: { canonicalName: 'Python', category: 'Backend' },
  django: { canonicalName: 'Django', category: 'Backend' },
  spring: { canonicalName: 'Spring Boot', category: 'Backend' },
  mongodb: { canonicalName: 'MongoDB', category: 'Database' },
  postgresql: { canonicalName: 'PostgreSQL', category: 'Database' },
  mysql: { canonicalName: 'MySQL', category: 'Database' },
  redis: { canonicalName: 'Redis', category: 'Database' },
  sql: { canonicalName: 'SQL', category: 'Database' },
  aws: { canonicalName: 'AWS', category: 'Cloud and DevOps' },
  gcp: { canonicalName: 'GCP', category: 'Cloud and DevOps' },
  azure: { canonicalName: 'Azure', category: 'Cloud and DevOps' },
  docker: { canonicalName: 'Docker', category: 'Cloud and DevOps' },
  kubernetes: { canonicalName: 'Kubernetes', category: 'Cloud and DevOps' },
  'ci/cd': { canonicalName: 'CI/CD', category: 'Cloud and DevOps' },
  git: { canonicalName: 'Git', category: 'Cloud and DevOps' },
  linux: { canonicalName: 'Linux', category: 'Cloud and DevOps' },
  'machine learning': { canonicalName: 'Machine Learning', category: 'AI and Machine Learning' },
  'deep learning': { canonicalName: 'Deep Learning', category: 'AI and Machine Learning' },
  pytorch: { canonicalName: 'PyTorch', category: 'AI and Machine Learning' },
  tensorflow: { canonicalName: 'TensorFlow', category: 'AI and Machine Learning' },
  'scikit-learn': { canonicalName: 'Scikit-learn', category: 'AI and Machine Learning' },
  pandas: { canonicalName: 'Pandas', category: 'Data and Analytics' },
  numpy: { canonicalName: 'NumPy', category: 'Data and Analytics' },
  'data analysis': { canonicalName: 'Data Analysis', category: 'Data and Analytics' },
  tableau: { canonicalName: 'Tableau', category: 'Data and Analytics' },
  figma: { canonicalName: 'Figma', category: 'Design' },
  'ui/ux design': { canonicalName: 'UI/UX Design', category: 'Design' },
  'ui design': { canonicalName: 'UI Design', category: 'Design' },
  'ux design': { canonicalName: 'UX Design', category: 'Design' },
  'user research': { canonicalName: 'User Research', category: 'Design' },
  wireframing: { canonicalName: 'Wireframing', category: 'Design' },
  prototyping: { canonicalName: 'Prototyping', category: 'Design' },
  'design systems': { canonicalName: 'Design Systems', category: 'Design' },
  agile: { canonicalName: 'Agile', category: 'Product and Management' },
  'product management': { canonicalName: 'Product Management', category: 'Product and Management' },
  testing: { canonicalName: 'Testing', category: 'Backend' },
  communication: { canonicalName: 'Communication', category: 'Soft Skills' },
  leadership: { canonicalName: 'Leadership', category: 'Soft Skills' },
}

export function buildStableSkillId(canonicalName) {
  const slug = String(canonicalName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `ns_${slug || 'unknown'}`
}

/**
 * Default batch-capable compatibility adapter backed by skillMatcher.js.
 * Phase 2.3 can supply an async/sync adapter resolving against the MongoDB Skill collection.
 */
export function defaultTaxonomyAdapter(rawNames = []) {
  const results = new Map()
  for (const raw of rawNames) {
    const cleaned = String(raw || '').trim()
    if (!cleaned) continue
    const key = legacyNormalizeKey(cleaned)
    const meta = CANONICAL_METADATA[key]
    if (meta) {
      results.set(cleaned, {
        skillId: null,
        canonicalName: meta.canonicalName,
        category: meta.category,
      })
    } else {
      results.set(cleaned, {
        skillId: null,
        canonicalName: cleaned,
        category: 'Other',
      })
    }
  }
  return results
}

/**
 * Normalize, deduplicate, categorize, and merge provenance for incoming skills.
 * - Preserves unknown skills cleanly.
 * - Never downgrades an already verified skill when an unverified duplicate arrives.
 * - Preserves multi-source provenance via `sources[]` while maintaining `source`.
 */
export function normalizeSkills(
  incomingSkills = [],
  {
    existingNormalized = [],
    projectSkills = [],
    defaultSource = 'manual',
    defaultVerified = defaultSource === 'manual',
    taxonomyAdapter = defaultTaxonomyAdapter,
  } = {}
) {
  const rawInputs = []

  const pushRaw = (item, fallbackSource, fallbackVerified) => {
    if (!item) return
    if (typeof item === 'string') {
      const trimmed = item.trim()
      if (!trimmed) return
      rawInputs.push({
        rawName: trimmed,
        source: fallbackSource,
        sources: [fallbackSource],
        verified: fallbackVerified,
        proficiency: 'unknown',
      })
    } else if (typeof item === 'object') {
      const rawName = String(item.rawName || item.canonicalName || '').trim()
      if (!rawName) return
      const source = ALLOWED_SKILL_SOURCES.includes(item.source) ? item.source : fallbackSource
      const sources = Array.isArray(item.sources) && item.sources.length > 0
        ? item.sources.filter((s) => ALLOWED_SKILL_SOURCES.includes(s))
        : [source]
      const proficiency = ALLOWED_PROFICIENCY_LEVELS.includes(item.proficiency)
        ? item.proficiency
        : 'unknown'
      rawInputs.push({
        rawName,
        source,
        sources: sources.length > 0 ? sources : [source],
        verified: Boolean(item.verified),
        proficiency,
      })
    }
  }

  for (const ex of existingNormalized || []) {
    pushRaw(ex, ex?.source || 'manual', Boolean(ex?.verified))
  }
  for (const inc of incomingSkills || []) {
    pushRaw(inc, defaultSource, defaultVerified)
  }
  for (const projSkill of projectSkills || []) {
    pushRaw(projSkill, 'project', false)
  }

  // Single batch lookup against taxonomy adapter
  const lookupMap = taxonomyAdapter(rawInputs.map((r) => r.rawName))
  const mergedMap = new Map()

  for (const entry of rawInputs) {
    const resolved = lookupMap.get(entry.rawName) || {
      skillId: null,
      canonicalName: entry.rawName,
      category: 'Other',
    }
    const canonicalKey = resolved.canonicalName.toLowerCase()

    if (!mergedMap.has(canonicalKey)) {
      const uniqueSources = Array.from(new Set(entry.sources))
      mergedMap.set(canonicalKey, {
        id: buildStableSkillId(resolved.canonicalName),
        skillId: resolved.skillId || null,
        rawName: entry.rawName,
        canonicalName: resolved.canonicalName,
        category: ALLOWED_SKILL_CATEGORIES.includes(resolved.category)
          ? resolved.category
          : 'Other',
        proficiency: entry.proficiency,
        source: uniqueSources.includes('manual') ? 'manual' : uniqueSources[0] || entry.source,
        sources: uniqueSources,
        verified: Boolean(entry.verified),
      })
    } else {
      const existing = mergedMap.get(canonicalKey)
      const combinedSources = Array.from(new Set([...existing.sources, ...entry.sources]))
      existing.sources = combinedSources
      if (combinedSources.includes('manual')) {
        existing.source = 'manual'
      }
      // Never downgrade an already verified skill
      existing.verified = Boolean(existing.verified || entry.verified)
      if (existing.proficiency === 'unknown' && entry.proficiency !== 'unknown') {
        existing.proficiency = entry.proficiency
      }
    }
  }

  return Array.from(mergedMap.values())
}

// ============================================================================
// Experience Duration Calculation (Inclusive Month Union — No Double-Counting)
// ============================================================================

const MONTH_MAP = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
}

/**
 * Parse common experience date strings into an integer month index (year * 12 + monthIndex).
 * Supports: "YYYY-MM", "YYYY-MM-DD", "Jan 2022", "January 2022", "2022", Date objects.
 */
export function parseToMonthIndex(value) {
  if (!value) return null
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.getUTCFullYear() * 12 + value.getUTCMonth()
  }

  const str = String(value).trim()
  if (!str) return null
  if (/^(present|current|now|ongoing)$/i.test(str)) return 'PRESENT'

  // YYYY-MM or YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2]) - 1
    if (year >= 1950 && year <= 2100 && month >= 0 && month <= 11) {
      return year * 12 + month
    }
    return null
  }

  // "Jan 2022" or "January 2022"
  const textMatch = str.match(/^([A-Za-z]+)\s+(\d{4})$/)
  if (textMatch) {
    const month = MONTH_MAP[textMatch[1].toLowerCase()]
    const year = Number(textMatch[2])
    if (month !== undefined && year >= 1950 && year <= 2100) {
      return year * 12 + month
    }
  }

  // Pure year "2022" -> default to January of that year
  const yearOnly = str.match(/^(\d{4})$/)
  if (yearOnly) {
    const year = Number(yearOnly[1])
    if (year >= 1950 && year <= 2100) {
      return year * 12
    }
  }

  const fallback = new Date(str)
  if (!Number.isNaN(fallback.getTime())) {
    return fallback.getUTCFullYear() * 12 + fallback.getUTCMonth()
  }

  return null
}

/**
 * Calculate total non-overlapping experience in months using inclusive month counting
 * (e.g., Jan 2022 to Dec 2022 = 12 months; Jan 2022 to Jan 2022 = 1 month).
 * Overlapping intervals are merged before summing so simultaneous roles are never double-counted.
 */
export function calculateTotalExperienceMonths(experienceList = [], now = new Date()) {
  if (!Array.isArray(experienceList) || experienceList.length === 0) return 0

  const currentMonthIdx = now.getUTCFullYear() * 12 + now.getUTCMonth()
  const intervals = []

  for (const exp of experienceList) {
    if (!exp || typeof exp !== 'object') continue
    const startIdx = parseToMonthIndex(exp.startDate)
    if (startIdx === null || startIdx === 'PRESENT') continue
    // Ignore invalid future start dates
    if (startIdx > currentMonthIdx) continue

    let endIdx
    if (exp.current === true) {
      endIdx = currentMonthIdx
    } else {
      const parsedEnd = parseToMonthIndex(exp.endDate)
      if (parsedEnd === 'PRESENT') {
        endIdx = currentMonthIdx
      } else if (parsedEnd === null) {
        // Missing end date on non-current entry -> skip safely rather than fabricating duration
        continue
      } else {
        endIdx = Math.min(parsedEnd, currentMonthIdx)
      }
    }

    if (endIdx < startIdx) continue
    intervals.push([startIdx, endIdx])
  }

  if (intervals.length === 0) return 0

  // Sort by start month ascending and merge overlapping or adjacent intervals
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged = [intervals[0]]
  for (let i = 1; i < intervals.length; i++) {
    const [start, end] = intervals[i]
    const last = merged[merged.length - 1]
    if (start <= last[1] + 1) {
      last[1] = Math.max(last[1], end)
    } else {
      merged.push([start, end])
    }
  }

  return merged.reduce((sum, [s, e]) => sum + (e - s + 1), 0)
}

// ============================================================================
// Enriched Profile Strength & Actionable Completeness Scoring (0–100)
// ============================================================================

function hasValidRecords(arr, requiredField) {
  if (!Array.isArray(arr) || arr.length === 0) return false
  return arr.some((item) => item && typeof item === 'object' && String(item[requiredField] || '').trim().length > 0)
}

/**
 * Compute deterministic 0..100 profile completeness with section breakdown & actionable suggestions.
 * Section weights sum strictly to 100 so overallScore + sum(potentialScoreGain) <= 100.
 */
export function calculateEnrichedProfileStrength(profile = {}) {
  const safe = profile || {}

  const hasBasicInfo = Boolean(
    String(safe.fullName || '').trim() &&
      String(safe.email || '').trim() &&
      (String(safe.phone || '').trim() || String(safe.location || '').trim())
  )
  const hasSummary = Boolean(
    String(safe.headline || '').trim() &&
      String(safe.headline || '').trim() !== 'SkillBridge Candidate' &&
      String(safe.about || '').trim().length >= 20
  )

  // Skills: prefer verified normalized skills; unverified skills only earn partial credit
  const normalized = Array.isArray(safe.normalizedSkills) ? safe.normalizedSkills : []
  const verifiedSkillsCount =
    normalized.length > 0
      ? normalized.filter((s) => s.verified).length
      : new Set((safe.skills || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean)).size
  const unverifiedSkillsCount = normalized.filter((s) => !s.verified).length

  let skillsScore = 0
  if (verifiedSkillsCount >= 3) {
    skillsScore = 15
  } else if (verifiedSkillsCount > 0) {
    skillsScore = 8
  } else if (unverifiedSkillsCount > 0) {
    skillsScore = 5
  }

  const hasEducation = hasValidRecords(safe.education, 'institution')
  const hasExperience = hasValidRecords(safe.experience, 'company') || hasValidRecords(safe.experience, 'title')
  const hasProjects = hasValidRecords(safe.projects, 'title')
  const hasCertifications = hasValidRecords(safe.certifications, 'name')
  const hasResume = Boolean(safe.resumeUploaded || (Array.isArray(safe.resumes) && safe.resumes.length > 0))

  const sectionScores = {
    basicInfo: { score: hasBasicInfo ? 15 : 0, max: 15 },
    summary: { score: hasSummary ? 10 : 0, max: 10 },
    skills: { score: skillsScore, max: 15 },
    education: { score: hasEducation ? 15 : 0, max: 15 },
    experience: { score: hasExperience ? 15 : 0, max: 15 },
    projects: { score: hasProjects ? 15 : 0, max: 15 },
    certifications: { score: hasCertifications ? 5 : 0, max: 5 },
    resume: { score: hasResume ? 10 : 0, max: 10 },
  }

  const overallScore = Math.min(
    100,
    Math.max(
      0,
      Object.values(sectionScores).reduce((sum, s) => sum + s.score, 0)
    )
  )

  const missingSections = []
  const suggestions = []

  if (!hasBasicInfo) {
    missingSections.push('basicInfo')
    suggestions.push({
      section: 'basicInfo',
      message: 'Complete your contact details (phone and location) so recruiters can reach you.',
      potentialScoreGain: 15,
      priority: 'high',
    })
  }
  if (!hasSummary) {
    missingSections.push('summary')
    suggestions.push({
      section: 'summary',
      message: 'Add a tailored headline and brief professional summary (20+ characters).',
      potentialScoreGain: 10,
      priority: 'medium',
    })
  }
  if (skillsScore < 15) {
    missingSections.push('skills')
    suggestions.push({
      section: 'skills',
      message:
        unverifiedSkillsCount > 0
          ? `Verify ${unverifiedSkillsCount} extracted skill(s) or add at least 3 verified technical skills.`
          : 'Add at least 3 verified skills to improve job matching accuracy.',
      potentialScoreGain: 15 - skillsScore,
      priority: 'high',
    })
  }
  if (!hasEducation) {
    missingSections.push('education')
    suggestions.push({
      section: 'education',
      message: 'Add your academic education background (institution and degree).',
      potentialScoreGain: 15,
      priority: 'high',
    })
  }
  if (!hasExperience) {
    missingSections.push('experience')
    suggestions.push({
      section: 'experience',
      message: 'Add internships or work experience with dates to calculate total experience.',
      potentialScoreGain: 15,
      priority: 'medium',
    })
  }
  if (!hasProjects) {
    missingSections.push('projects')
    suggestions.push({
      section: 'projects',
      message: 'Add at least one project with a description and technologies.',
      potentialScoreGain: 15,
      priority: 'high',
    })
  }
  if (!hasCertifications) {
    missingSections.push('certifications')
    suggestions.push({
      section: 'certifications',
      message: 'Add relevant certifications to strengthen recruiter confidence.',
      potentialScoreGain: 5,
      priority: 'low',
    })
  }
  if (!hasResume) {
    missingSections.push('resume')
    suggestions.push({
      section: 'resume',
      message: 'Upload a PDF or DOCX resume to apply to roles with one click.',
      potentialScoreGain: 10,
      priority: 'high',
    })
  }

  return {
    overallScore,
    sectionScores,
    missingSections,
    suggestions,
  }
}

/**
 * Main entry point: enrich a StudentProfile with normalized skills, experience duration,
 * primary domain, enriched completeness score, and bumped profileVersion.
 */
export function enrichProfile(
  profile = {},
  {
    incomingSkills = null,
    preserveNormalizedSkills = false,
    skillSource = 'manual',
    skillVerified = skillSource === 'manual',
    taxonomyAdapter = defaultTaxonomyAdapter,
    now = new Date(),
  } = {}
) {
  const projectSkills = (profile.projects || []).flatMap((p) =>
    Array.isArray(p?.technologies) ? p.technologies : Array.isArray(p?.skills) ? p.skills : []
  )

  const existingNormalized = Array.isArray(profile.normalizedSkills) ? profile.normalizedSkills : []

  let normalizedSkills
  if (preserveNormalizedSkills) {
    normalizedSkills = existingNormalized
  } else if (incomingSkills !== null) {
    normalizedSkills = normalizeSkills(incomingSkills, {
      existingNormalized,
      projectSkills,
      defaultSource: skillSource,
      defaultVerified: skillVerified,
      taxonomyAdapter,
    })
  } else {
    // Re-syncing profile.skills: preserve provenance of skills that already exist in normalizedSkills
    const existingByCanonical = new Map(
      existingNormalized.map((s) => [String(s.canonicalName || s.rawName || '').toLowerCase(), s])
    )
    const rawSkills = (profile.skills || []).map((item) => {
      if (typeof item === 'string') {
        const match = existingByCanonical.get(item.trim().toLowerCase())
        if (match) return match
      }
      return item
    })
    normalizedSkills = normalizeSkills(rawSkills, {
      existingNormalized: [],
      projectSkills,
      defaultSource: skillSource,
      defaultVerified: skillVerified,
      taxonomyAdapter,
    })
  }

  // Keep flat `skills[]` synchronized with canonical names for full backward compatibility
  const canonicalSkillNames = normalizedSkills.map((s) => s.canonicalName)
  const totalExperienceMonths = calculateTotalExperienceMonths(profile.experience || [], now)
  const primaryDomain = inferPrimaryDomain({
    normalizedSkills,
    experience: profile.experience || [],
    projects: profile.projects || [],
    education: profile.education || [],
  })

  const enrichedCandidate = {
    ...profile,
    skills: canonicalSkillNames,
    normalizedSkills,
    totalExperienceMonths,
    primaryDomain,
  }

  const completeness = calculateEnrichedProfileStrength(enrichedCandidate)
  const nextVersion = Number(profile.profileVersion || 0) + 1

  return {
    skills: canonicalSkillNames,
    normalizedSkills,
    totalExperienceMonths,
    primaryDomain,
    profileStrength: completeness.overallScore,
    completeness,
    profileVersion: nextVersion,
  }
}

/**
 * Verify or reject skills on an existing profile, preserving manually verified skills
 * and recalculating profile intelligence deterministically.
 */
export function applySkillVerification(profile = {}, { action, skillIds = [], canonicalNames = [] }) {
  const idSet = new Set((skillIds || []).map((id) => String(id).trim().toLowerCase()))
  const nameSet = new Set((canonicalNames || []).map((n) => String(n).trim().toLowerCase()))

  const currentNormalized =
    Array.isArray(profile.normalizedSkills) && profile.normalizedSkills.length > 0
      ? profile.normalizedSkills.map((s) => ({ ...s }))
      : normalizeSkills(profile.skills || [], { defaultSource: 'manual', defaultVerified: true })

  let matchedCount = 0
  const nextNormalized = []

  for (const skill of currentNormalized) {
    const isTarget =
      idSet.has(String(skill.id || '').toLowerCase()) ||
      nameSet.has(String(skill.canonicalName || '').toLowerCase())

    if (!isTarget) {
      nextNormalized.push(skill)
      continue
    }

    matchedCount += 1
    if (action === 'verify') {
      nextNormalized.push({
        ...skill,
        verified: true,
      })
    } else if (action === 'reject') {
      // Preserve manually verified skills; remove unverified or parsed skills
      if (skill.verified && skill.source === 'manual' && !skill.sources?.includes('parsed')) {
        nextNormalized.push(skill)
      }
      // Otherwise omit (rejected/removed)
    }
  }

  const enriched = enrichProfile(
    {
      ...profile,
      normalizedSkills: nextNormalized,
      skills: nextNormalized.map((s) => s.canonicalName),
    },
    { preserveNormalizedSkills: true }
  )

  return {
    matchedCount,
    ...enriched,
  }
}
