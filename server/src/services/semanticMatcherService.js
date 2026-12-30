import {
  buildStudentProfileText,
  buildJobText,
  computeEmbeddingContentHash,
  cosineSimilarity,
} from './embeddingService.js'
import {
  resolveSkillSync,
  normalizeSkillName,
  calculateSkillProximitySync,
} from './skillTaxonomyService.js'
import { calculateTotalExperienceMonths } from './profileIntelligenceService.js'

export const HYBRID_WEIGHTS = Object.freeze({
  semantic: 0.4,
  skills: 0.35,
  experienceEducation: 0.15,
  locationMode: 0.1,
})

const FALLBACK_WEIGHT_TOTAL =
  HYBRID_WEIGHTS.skills + HYBRID_WEIGHTS.experienceEducation + HYBRID_WEIGHTS.locationMode // 0.60

function clampScore(value) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function getDemandPriority(demandScore) {
  if (typeof demandScore !== 'number') return 'Recommended'
  if (demandScore >= 85) return 'High'
  if (demandScore >= 65) return 'Medium'
  return 'Recommended'
}

/**
 * Factor 1: Semantic Similarity (40%) using stored dense vector embeddings.
 * Validates freshness, non-staleness, compatible models, and matching dimensions.
 */
function evaluateSemanticSimilarity(studentProfile, job) {
  const sVec = studentProfile?.profileEmbedding
  const jVec = job?.jobEmbedding

  if (!Array.isArray(sVec) || sVec.length === 0) {
    return { available: false, score: null, reason: 'Student profile embedding is not yet generated.' }
  }
  if (!Array.isArray(jVec) || jVec.length === 0) {
    return { available: false, score: null, reason: 'Job embedding is not yet generated.' }
  }

  if (studentProfile.embeddingStatus === 'stale' || studentProfile.embeddingStatus === 'failed') {
    return { available: false, score: null, reason: 'Student profile embedding is stale and awaiting refresh.' }
  }
  if (job.embeddingStatus === 'stale' || job.embeddingStatus === 'failed') {
    return { available: false, score: null, reason: 'Job embedding is stale and awaiting refresh.' }
  }

  // Verify content hashes match current text when hashes are recorded
  if (studentProfile.embeddingContentHash) {
    const currentHash = computeEmbeddingContentHash(buildStudentProfileText(studentProfile))
    if (currentHash && currentHash !== studentProfile.embeddingContentHash) {
      return { available: false, score: null, reason: 'Student profile changed since its embedding was generated.' }
    }
  }
  if (job.embeddingContentHash) {
    const currentHash = computeEmbeddingContentHash(buildJobText(job))
    if (currentHash && currentHash !== job.embeddingContentHash) {
      return { available: false, score: null, reason: 'Job listing changed since its embedding was generated.' }
    }
  }

  if (studentProfile.embeddingModel && job.embeddingModel && studentProfile.embeddingModel !== job.embeddingModel) {
    return {
      available: false,
      score: null,
      reason: `Incompatible embedding models (${studentProfile.embeddingModel} vs ${job.embeddingModel}).`,
    }
  }

  if (sVec.length !== jVec.length) {
    return {
      available: false,
      score: null,
      reason: `Incompatible embedding dimensions (${sVec.length} vs ${jVec.length}).`,
    }
  }

  try {
    const rawCosine = cosineSimilarity(sVec, jVec)
    const score = clampScore(Math.max(0, rawCosine) * 100)
    return {
      available: true,
      score,
      rawCosine: Number(rawCosine.toFixed(4)),
      model: studentProfile.embeddingModel || job.embeddingModel || null,
      dimensions: sVec.length,
      reason: null,
    }
  } catch (err) {
    return { available: false, score: null, reason: err.message }
  }
}

/**
 * Factor 2: Taxonomy Skill Overlap (35%) using skillTaxonomyService.js.
 * Supports mandatory & preferred skills, deduplication, verified/unverified awareness,
 * and proximity scoring (1.0 exact/alias, 0.6 parent-child, 0.4 related/sibling, 0 none).
 */
function evaluateTaxonomySkills(studentProfile, job) {
  const normalizedProfileSkills = Array.isArray(studentProfile?.normalizedSkills)
    ? studentProfile.normalizedSkills
    : []
  const flatProfileSkills = Array.isArray(studentProfile?.skills) ? studentProfile.skills : []

  // Deduplicate student skills while preserving verified status
  const studentSkillMap = new Map()
  for (const ns of normalizedProfileSkills) {
    const name = String(ns?.canonicalName || ns?.rawName || '').trim()
    if (!name) continue
    const resolved = resolveSkillSync(name, { allowFuzzy: false })
    const key = resolved.skill ? resolved.skill.slug : normalizeSkillName(name)
    if (!key) continue
    const prev = studentSkillMap.get(key)
    studentSkillMap.set(key, {
      name: resolved.skill ? resolved.skill.canonicalName : name,
      verified: Boolean(prev?.verified || ns.verified),
      resolved,
    })
  }
  for (const sk of flatProfileSkills) {
    const name = String(sk || '').trim()
    if (!name) continue
    const resolved = resolveSkillSync(name, { allowFuzzy: false })
    const key = resolved.skill ? resolved.skill.slug : normalizeSkillName(name)
    if (!key || studentSkillMap.has(key)) continue
    studentSkillMap.set(key, {
      name: resolved.skill ? resolved.skill.canonicalName : name,
      verified: true,
      resolved,
    })
  }

  const studentSkills = Array.from(studentSkillMap.values())

  // Deduplicate job mandatory & preferred skills
  const jobMandatoryRaw = Array.isArray(job?.skills) && job.skills.length > 0 ? job.skills : job?.tags || []
  const jobPreferredRaw = Array.isArray(job?.preferredSkills) ? job.preferredSkills : []

  const seenJobKeys = new Set()
  const jobSkillTargets = []

  const addJobTarget = (raw, tier, weight) => {
    const trimmed = String(raw || '').trim()
    if (!trimmed) return
    const resolved = resolveSkillSync(trimmed, { allowFuzzy: false })
    const key = resolved.skill ? resolved.skill.slug : normalizeSkillName(trimmed)
    if (!key || seenJobKeys.has(key)) return
    seenJobKeys.add(key)
    jobSkillTargets.push({
      raw: trimmed,
      canonicalName: resolved.skill ? resolved.skill.canonicalName : trimmed,
      tier,
      weight,
      taxonomySkill: resolved.skill,
    })
  }

  jobMandatoryRaw.forEach((s) => addJobTarget(s, 'required', 1.0))
  jobPreferredRaw.forEach((s) => addJobTarget(s, 'preferred', 0.5))

  if (jobSkillTargets.length === 0) {
    return {
      score: 100,
      matchedSkills: [],
      matchingSkills: [],
      relatedMatches: [],
      missingSkills: [],
      suggestedImprovements: [],
      totalRequired: 0,
      matchingCount: 0,
    }
  }

  const matchedSkills = []
  const matchingSkills = []
  const relatedMatches = []
  const missingSkills = []
  const missingSkillMeta = []

  let earnedWeight = 0
  let totalWeight = 0

  for (const target of jobSkillTargets) {
    totalWeight += target.weight
    let best = null

    for (const candidate of studentSkills) {
      const prox = calculateSkillProximitySync(candidate.name, target.raw)
      if (prox.score > 0 && (!best || prox.score > best.score)) {
        best = {
          score: prox.score,
          reason: prox.reason,
          explanation: prox.explanation,
          candidateName: candidate.name,
          verified: candidate.verified,
        }
      }
    }

    if (best && best.score === 1.0) {
      earnedWeight += target.weight * 1.0
      matchingSkills.push(target.raw)
      matchedSkills.push({
        skill: target.raw,
        canonicalName: target.canonicalName,
        matchedBy: best.candidateName,
        matchType: 'exact',
        proximityScore: 1.0,
        tier: target.tier,
        verified: best.verified,
        explanation: best.explanation,
      })
    } else if (best && best.score > 0) {
      // Partial taxonomy relationship (0.6 parent-child or 0.4 related/sibling) — never treated as exact
      earnedWeight += target.weight * best.score
      const partialObj = {
        skill: target.raw,
        canonicalName: target.canonicalName,
        matchedBy: best.candidateName,
        matchType: best.reason,
        proximityScore: best.score,
        tier: target.tier,
        verified: best.verified,
        explanation: best.explanation,
      }
      matchedSkills.push(partialObj)
      relatedMatches.push({
        requiredSkill: target.raw,
        profileSkill: best.candidateName,
        score: best.score,
        reason: best.reason,
        explanation: best.explanation,
      })
      if (target.tier === 'required') {
        missingSkills.push(target.raw)
        missingSkillMeta.push(target)
      }
    } else {
      if (target.tier === 'required') {
        missingSkills.push(target.raw)
      }
      missingSkillMeta.push(target)
    }
  }

  const score = totalWeight > 0 ? clampScore((earnedWeight / totalWeight) * 100) : 100

  const suggestedImprovements = missingSkillMeta.slice(0, 4).map((item) => {
    const tax = item.taxonomySkill
    if (tax) {
      return {
        skill: item.raw,
        priority: getDemandPriority(tax.demandScore),
        estHours: tax.estHours || 10,
        tip:
          tax.learningTips ||
          `Build practical fluency in ${tax.canonicalName} and demonstrate it in a portfolio project.`,
      }
    }
    return {
      skill: item.raw,
      priority: 'Recommended',
      estHours: 6,
      tip: `Review foundational concepts and build a hands-on mini-project demonstrating ${item.raw}.`,
    }
  })

  return {
    score,
    matchedSkills,
    matchingSkills,
    relatedMatches,
    missingSkills,
    suggestedImprovements,
    totalRequired: jobMandatoryRaw.length,
    matchingCount: matchingSkills.length,
  }
}

/**
 * Parse job experience string (e.g. "Fresher / 0-1 yr", "2-4 years", "3+ yrs", "Internship")
 */
export function parseJobExperienceRange(experienceText = '', jobType = '') {
  const text = String(experienceText || '').trim().toLowerCase()
  const isInternship =
    String(jobType || '').toLowerCase() === 'internship' || text.includes('intern')

  if (!text) {
    return { minMonths: 0, maxMonths: isInternship ? 12 : null, isInternship, specified: false }
  }

  if (text.includes('fresher') || text.includes('entry')) {
    const rangeMatch = text.match(/(\d+)\s*[-–to]+\s*(\d+)\s*(?:yr|year)/)
    if (rangeMatch) {
      return {
        minMonths: Number(rangeMatch[1]) * 12,
        maxMonths: Number(rangeMatch[2]) * 12,
        isInternship,
        specified: true,
      }
    }
    return { minMonths: 0, maxMonths: 12, isInternship, specified: true }
  }

  const monthRange = text.match(/(\d+)\s*[-–to]+\s*(\d+)\s*(?:mo|month)/)
  if (monthRange) {
    return {
      minMonths: Number(monthRange[1]),
      maxMonths: Number(monthRange[2]),
      isInternship,
      specified: true,
    }
  }

  const yearRange = text.match(/(\d+)\s*[-–to]+\s*(\d+)\s*(?:yr|year)/)
  if (yearRange) {
    return {
      minMonths: Number(yearRange[1]) * 12,
      maxMonths: Number(yearRange[2]) * 12,
      isInternship,
      specified: true,
    }
  }

  const plusYears = text.match(/(\d+)\s*\+\s*(?:yr|year)/)
  if (plusYears) {
    return {
      minMonths: Number(plusYears[1]) * 12,
      maxMonths: null,
      isInternship,
      specified: true,
    }
  }

  const singleYear = text.match(/(\d+)\s*(?:yr|year)/)
  if (singleYear) {
    const m = Number(singleYear[1]) * 12
    return { minMonths: m, maxMonths: m + 24, isInternship, specified: true }
  }

  return { minMonths: 0, maxMonths: null, isInternship, specified: false }
}

const DEGREE_LEVELS = [
  { rank: 1, patterns: ['diploma', 'associate', 'high school'] },
  { rank: 2, patterns: ['bachelor', 'b.tech', 'btech', 'b.e', 'b.sc', 'bsc', 'b.des', 'bdes', 'bca', 'ba ', 'bs ', 'undergraduate', 'b.s', 'b.a'] },
  { rank: 3, patterns: ['master', 'm.tech', 'mtech', 'm.sc', 'msc', 'mca', 'mba', 'ms ', 'm.s', 'graduate'] },
  { rank: 4, patterns: ['phd', 'ph.d', 'doctorate'] },
]

function detectDegreeRank(text) {
  const lower = ` ${String(text || '').toLowerCase()} `
  let highest = 0
  for (const lvl of DEGREE_LEVELS) {
    if (lvl.patterns.some((p) => lower.includes(p))) {
      highest = Math.max(highest, lvl.rank)
    }
  }
  return highest
}

/**
 * Factor 3: Experience and Education Fit (15%).
 * Uses Phase 2.2 totalExperienceMonths, handles internships fairly, and distinguishes
 * missing education data from confirmed mismatches.
 */
function evaluateExperienceEducation(studentProfile, job) {
  const strengths = []
  const considerations = []

  // Experience sub-score (65% of Factor 3)
  const studentMonths =
    typeof studentProfile?.totalExperienceMonths === 'number' &&
    studentProfile.totalExperienceMonths >= 0
      ? studentProfile.totalExperienceMonths
      : calculateTotalExperienceMonths(studentProfile?.experience || [])

  const expReq = parseJobExperienceRange(job?.experience, job?.type)
  let expScore = 80

  if (expReq.isInternship && expReq.minMonths === 0) {
    expScore = 100
    strengths.push('Internship role aligns well with student and early-career experience levels.')
  } else if (!expReq.specified || expReq.minMonths === 0) {
    expScore = 95
    if (studentMonths > 0) {
      strengths.push(`Your recorded experience (${studentMonths} months) meets entry-level expectations.`)
    }
  } else if (studentMonths >= expReq.minMonths) {
    if (expReq.maxMonths !== null && studentMonths > expReq.maxMonths + 36) {
      expScore = 85
      considerations.push('Your recorded experience exceeds the typical range listed for this role.')
    } else {
      expScore = 100
      strengths.push('Your experience is within the expected range for this role.')
    }
  } else {
    const ratio = expReq.minMonths > 0 ? studentMonths / expReq.minMonths : 0
    expScore = clampScore(Math.max(25, ratio * 90))
    const reqYears = (expReq.minMonths / 12).toFixed(1).replace(/\.0$/, '')
    considerations.push(
      `This role expects at least ${reqYears} year(s) of experience (${studentMonths} months currently recorded in your profile).`
    )
  }

  // Education sub-score (35% of Factor 3)
  const jobEduText = [
    job?.educationRequirement || '',
    ...(Array.isArray(job?.requirements) ? job.requirements : []),
  ].join(' ')
  const requiredRank = detectDegreeRank(jobEduText)

  const studentEduText = [
    studentProfile?.degree || '',
    ...(Array.isArray(studentProfile?.education)
      ? studentProfile.education.map((e) => `${e?.degree || ''} ${e?.fieldOfStudy || ''}`)
      : []),
  ]
    .join(' ')
    .trim()
  const studentRank = detectDegreeRank(studentEduText)

  let eduScore = 85
  if (requiredRank === 0) {
    eduScore = 95
  } else if (!studentEduText || studentRank === 0) {
    // Missing education info is NOT treated as a confirmed mismatch
    eduScore = 70
    considerations.push(
      'Education details are incomplete in your profile; add your degree to improve education-fit accuracy.'
    )
  } else if (studentRank >= requiredRank) {
    eduScore = 100
    strengths.push('Your education background satisfies the stated qualification level.')
  } else {
    eduScore = 45
    considerations.push('The job specifies a higher degree level than currently listed in your profile.')
  }

  const score = clampScore(expScore * 0.65 + eduScore * 0.35)
  return { score, expScore, eduScore, studentMonths, strengths, considerations }
}

function normalizeCityTokens(locationStr) {
  return String(locationStr || '')
    .toLowerCase()
    .split(/[,/|–-]+/)
    .map((s) => s.trim())
    .filter((s) => s && s !== 'remote' && s !== 'hybrid' && s !== 'on-site' && s !== 'onsite')
}

function locationsCompatible(studentLoc, jobLoc) {
  const sTokens = normalizeCityTokens(studentLoc)
  const jTokens = normalizeCityTokens(jobLoc)
  if (sTokens.length === 0 || jTokens.length === 0) return null // missing data
  // Compare primary city tokens so two different cities in the same country (e.g. "Mumbai, India" vs "Delhi, India") do not falsely match for On-site/Hybrid roles
  const sCity = sTokens[0]
  const jCity = jTokens[0]
  return sCity === jCity || sCity.includes(jCity) || jCity.includes(sCity)
}

/**
 * Factor 4: Location and Work-Mode Fit (10%).
 * Remote jobs are never penalized for different cities; missing preferences are handled fairly.
 */
function evaluateLocationWorkMode(studentProfile, job) {
  const strengths = []
  const considerations = []

  const arrangement = String(job?.arrangement || 'Remote').trim().toLowerCase()
  const jobLocation = String(job?.location || '').trim()
  const studentLocation = String(
    studentProfile?.preferredLocation || studentProfile?.location || ''
  ).trim()
  const preferredModes = Array.isArray(studentProfile?.preferredWorkModes)
    ? studentProfile.preferredWorkModes.map((m) => String(m || '').trim().toLowerCase()).filter(Boolean)
    : []

  const hasModePreference = preferredModes.length > 0
  const modeMatches =
    !hasModePreference ||
    preferredModes.includes(arrangement) ||
    (arrangement === 'on-site' && preferredModes.includes('onsite'))

  if (arrangement === 'remote') {
    if (modeMatches) {
      strengths.push('Remote work arrangement is compatible regardless of your city.')
      return { score: 100, strengths, considerations }
    }
    considerations.push('This role is Remote, while your profile prefers a different work mode.')
    return { score: 80, strengths, considerations }
  }

  const locMatch = locationsCompatible(studentLocation, jobLocation)

  if (arrangement === 'hybrid') {
    if (locMatch === true && modeMatches) {
      strengths.push(`Hybrid role in ${jobLocation} aligns with your location.`)
      return { score: 100, strengths, considerations }
    }
    if (locMatch === null) {
      considerations.push(
        `This is a Hybrid role in ${jobLocation || 'the listed office'}; add your preferred location for a more precise fit.`
      )
      return { score: modeMatches ? 75 : 60, strengths, considerations }
    }
    if (locMatch === true) {
      considerations.push('Location matches, though Hybrid differs from your preferred work mode.')
      return { score: 75, strengths, considerations }
    }
    considerations.push(
      `This Hybrid role is based in ${jobLocation}, which differs from your listed location (${studentLocation}).`
    )
    return { score: 45, strengths, considerations }
  }

  // On-site
  if (locMatch === true && modeMatches) {
    strengths.push(`On-site location (${jobLocation}) matches your profile location.`)
    return { score: 100, strengths, considerations }
  }
  if (locMatch === null) {
    considerations.push(
      `This is an On-site role in ${jobLocation || 'the employer location'}; add your city to verify commute compatibility.`
    )
    return { score: modeMatches ? 65 : 50, strengths, considerations }
  }
  if (locMatch === true) {
    considerations.push('Location matches, though On-site differs from your preferred work mode.')
    return { score: 75, strengths, considerations }
  }

  considerations.push(
    `This On-site role is in ${jobLocation}, which does not match your listed location (${studentLocation}).`
  )
  return { score: 30, strengths, considerations }
}

/**
 * Compute transparent 4-factor Hybrid Semantic Match (or renormalized fallback when embeddings
 * are unavailable/stale/incompatible). Deterministic for identical inputs.
 */
export function computeMatch(studentProfile = {}, job = {}) {
  const semantic = evaluateSemanticSimilarity(studentProfile, job)
  const skills = evaluateTaxonomySkills(studentProfile, job)
  const expEdu = evaluateExperienceEducation(studentProfile, job)
  const locMode = evaluateLocationWorkMode(studentProfile, job)

  let overallScore
  let matchingMode
  let weightsUsed

  if (semantic.available) {
    matchingMode = 'hybrid'
    weightsUsed = {
      semantic: HYBRID_WEIGHTS.semantic,
      skills: HYBRID_WEIGHTS.skills,
      experienceEducation: HYBRID_WEIGHTS.experienceEducation,
      locationMode: HYBRID_WEIGHTS.locationMode,
    }
    overallScore = clampScore(
      semantic.score * HYBRID_WEIGHTS.semantic +
        skills.score * HYBRID_WEIGHTS.skills +
        expEdu.score * HYBRID_WEIGHTS.experienceEducation +
        locMode.score * HYBRID_WEIGHTS.locationMode
    )
  } else {
    matchingMode = 'fallback'
    const wSkills = HYBRID_WEIGHTS.skills / FALLBACK_WEIGHT_TOTAL
    const wExpEdu = HYBRID_WEIGHTS.experienceEducation / FALLBACK_WEIGHT_TOTAL
    const wLocMode = HYBRID_WEIGHTS.locationMode / FALLBACK_WEIGHT_TOTAL
    weightsUsed = {
      semantic: 0,
      skills: Number(wSkills.toFixed(4)),
      experienceEducation: Number(wExpEdu.toFixed(4)),
      locationMode: Number(wLocMode.toFixed(4)),
    }
    overallScore = clampScore(
      skills.score * wSkills + expEdu.score * wExpEdu + locMode.score * wLocMode
    )
  }

  let matchLevel = 'High Compatibility'
  let matchBadgeColor = 'emerald'
  if (overallScore < 50) {
    matchLevel = 'Growth Opportunity'
    matchBadgeColor = 'amber'
  } else if (overallScore < 75) {
    matchLevel = 'Moderate Match'
    matchBadgeColor = 'indigo'
  }

  // Build explainable strengths, considerations, and summary reasons grounded in actual data
  const strengths = []
  const considerations = []

  if (semantic.available) {
    if (semantic.score >= 70) {
      strengths.push(
        `Strong semantic alignment (${semantic.score}%) between your profile narrative/projects and the job description.`
      )
    } else if (semantic.score >= 45) {
      strengths.push(
        `Moderate semantic alignment (${semantic.score}%) with the role's responsibilities and domain.`
      )
    } else {
      considerations.push(
        `Low semantic similarity (${semantic.score}%) between your profile text and this job description.`
      )
    }
  } else {
    considerations.push(
      `Semantic embeddings unavailable (${semantic.reason}); score uses renormalized taxonomy skills, experience/education, and location/work-mode weights.`
    )
  }

  const exactVerified = skills.matchedSkills.filter((m) => m.matchType === 'exact' && m.verified)
  const exactUnverified = skills.matchedSkills.filter((m) => m.matchType === 'exact' && !m.verified)
  if (exactVerified.length > 0) {
    const names = exactVerified.slice(0, 4).map((m) => m.canonicalName).join(', ')
    strengths.push(`Verified skills matching this role: ${names}.`)
  }
  if (exactUnverified.length > 0) {
    const names = exactUnverified.slice(0, 3).map((m) => m.canonicalName).join(', ')
    considerations.push(
      `Matched skills pending your verification in profile: ${names}.`
    )
  }
  if (skills.relatedMatches.length > 0) {
    const sample = skills.relatedMatches[0]
    strengths.push(
      `Related taxonomy skill credit: "${sample.profileSkill}" partially supports "${sample.requiredSkill}" (${Math.round(sample.score * 100)}% proximity).`
    )
  }
  if (skills.missingSkills.length > 0) {
    const missingPreview = skills.missingSkills.slice(0, 3).join(', ')
    considerations.push(
      `Missing required skill${skills.missingSkills.length > 1 ? 's' : ''}: ${missingPreview}.`
    )
  }

  strengths.push(...expEdu.strengths, ...locMode.strengths)
  considerations.push(...expEdu.considerations, ...locMode.considerations)

  const reasons = [...strengths.slice(0, 3), ...considerations.slice(0, 2)]

  return {
    overallScore,
    matchScore: overallScore, // Backward compatibility alias
    matchLevel,
    matchBadgeColor,
    matchingMode,
    semanticAvailable: semantic.available,
    fallbackReason: semantic.available ? null : semantic.reason,
    weightsUsed,
    breakdown: {
      semantic: semantic.available ? semantic.score : null,
      skills: skills.score,
      experienceEducation: expEdu.score,
      locationMode: locMode.score,
    },
    totalRequired: skills.totalRequired,
    matchingCount: skills.matchingCount,
    missingCount: skills.missingSkills.length,
    matchedSkills: skills.matchedSkills,
    matchingSkills: skills.matchingSkills,
    relatedMatches: skills.relatedMatches,
    missingSkills: skills.missingSkills,
    suggestedImprovements: skills.suggestedImprovements,
    strengths,
    considerations,
    reasons,
    calculationDetails: {
      formula: semantic.available
        ? 'Overall = (Semantic × 0.40) + (Taxonomy Skills × 0.35) + (Experience/Education × 0.15) + (Location/Mode × 0.10)'
        : 'Fallback Overall = (Taxonomy Skills × 58.3%) + (Experience/Education × 25.0%) + (Location/Mode × 16.7%)',
      matchingMode,
      semanticModel: semantic.model || null,
      matchingCount: skills.matchingCount,
      totalRequired: skills.totalRequired,
      isAI: semantic.available,
      algorithm: semantic.available
        ? 'Hybrid Semantic Vector Similarity + Taxonomy Proximity + Structured Fit'
        : 'Skill-Based Fallback (Taxonomy Proximity + Structured Fit)',
    },
    disclaimer:
      'This compatibility analysis is provided for informational and career-readiness guidance only. It never makes automated hiring or rejection decisions and does not guarantee shortlisting or employment.',
  }
}
