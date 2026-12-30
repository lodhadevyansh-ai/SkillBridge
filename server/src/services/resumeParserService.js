import crypto from 'crypto'
import { ResumeParseJob } from '../models/ResumeParseJob.js'
import { StudentProfile } from '../models/StudentProfile.js'
import { isDatabaseConnected, assertProductionDatabase } from '../config/database.js'
import { cloudinaryService } from './cloudinaryService.js'
import { extractResumeText, MIN_MEANINGFUL_PDF_CHARS } from './resumeTextExtractor.js'
import {
  parsedResumeOutputSchema,
  applyParsedProfileSchema,
} from '../validators/resumeParse.validator.js'
import { studentStore } from '../db/studentStore.js'
import { enrichProfile } from './profileIntelligenceService.js'
import { runInTransaction } from '../utils/withTransaction.js'
import { AppError } from '../utils/AppError.js'
import { logger } from '../utils/logger.js'

const DEFAULT_AI_TIMEOUT_MS = 25000

// In-memory store strictly for non-production environments without MONGODB_URI
const memoryParseJobs = new Map()

export function computeTextHash(text) {
  return crypto
    .createHash('sha256')
    .update(String(text || ''), 'utf8')
    .digest('hex')
}

/**
 * Safely recover a JSON object from an LLM text response that may include
 * markdown code fences or leading/trailing prose.
 */
export function tryRecoverJson(rawOutput) {
  if (rawOutput && typeof rawOutput === 'object') {
    return rawOutput
  }
  if (typeof rawOutput !== 'string') return null

  const trimmed = rawOutput.trim()
  if (!trimmed) return null

  try {
    return JSON.parse(trimmed)
  } catch {
    // Attempt fenced code block extraction
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenceMatch) {
      try {
        return JSON.parse(fenceMatch[1].trim())
      } catch {
        // continue to brace extraction
      }
    }

    // Attempt outermost JSON object extraction
    const firstBrace = trimmed.indexOf('{')
    const lastBrace = trimmed.lastIndexOf('}')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

/**
 * Deterministic structured resume parser used when no external paid AI API key
 * is configured in non-production/local environments.
 * Never fabricates information not present in the extracted text.
 */
export function deterministicResumeFallbackParser(text) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  const knownSkills = [
    'JavaScript', 'TypeScript', 'React', 'Node.js', 'Express', 'MongoDB',
    'PostgreSQL', 'Python', 'Java', 'C++', 'SQL', 'Docker', 'Kubernetes',
    'AWS', 'Git', 'Tailwind CSS', 'Next.js', 'GraphQL', 'Redis', 'HTML',
    'CSS', 'Figma', 'Machine Learning', 'TensorFlow', 'PyTorch', 'REST API',
    'Vitest', 'Jest', 'CI/CD', 'Linux',
  ]

  const lowerText = text.toLowerCase()
  const skills = knownSkills.filter((skill) => {
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(lowerText)
  })

  // Extract section blocks by common headings
  const sections = {
    header: [],
    education: [],
    experience: [],
    projects: [],
    certifications: [],
    skills: [],
  }

  let currentSection = 'header'
  for (const line of lines) {
    if (/^(education|academic|qualifications)\b/i.test(line) && line.length < 40) {
      currentSection = 'education'
      continue
    }
    if (/^(experience|work experience|employment|internships?)\b/i.test(line) && line.length < 40) {
      currentSection = 'experience'
      continue
    }
    if (/^(projects?|personal projects?|key projects?)\b/i.test(line) && line.length < 40) {
      currentSection = 'projects'
      continue
    }
    if (/^(certifications?|licenses?|certificates?)\b/i.test(line) && line.length < 40) {
      currentSection = 'certifications'
      continue
    }
    if (/^(skills?|technical skills?|technologies)\b/i.test(line) && line.length < 40) {
      currentSection = 'skills'
      continue
    }
    sections[currentSection].push(line)
  }

  // Parse additional comma/pipe-separated skills from Skills section
  for (const line of sections.skills) {
    const parts = line
      .replace(/^[^:]+:/, '')
      .split(/[,|•·]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 40)
    for (const p of parts) {
      if (!skills.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
        skills.push(p)
      }
    }
  }

  // Education extraction
  const education = []
  for (const line of sections.education) {
    const years = line.match(/(20\d{2}|19\d{2})/g) || []
    const parts = line.split(/[|–—-]/).map((p) => p.trim()).filter(Boolean)
    if (parts.length >= 1 && line.length >= 6) {
      education.push({
        institution: parts[0].slice(0, 200),
        degree: (parts[1] || '').slice(0, 150),
        fieldOfStudy: (parts[2] || '').slice(0, 150),
        startYear: years[0] || '',
        endYear: years[1] || years[0] || '',
        grade: (line.match(/(?:CGPA|GPA)[:\s]*([0-9.]+(?:\s*\/\s*[0-9.]+)?)/i)?.[1] || '').slice(0, 40),
      })
    }
  }

  // Experience extraction
  const experience = []
  for (const line of sections.experience) {
    if (line.startsWith('-') || line.startsWith('•')) {
      if (experience.length > 0) {
        const last = experience[experience.length - 1]
        last.description = [last.description, line.replace(/^[-•]\s*/, '')]
          .filter(Boolean)
          .join(' ')
          .slice(0, 2000)
      }
      continue
    }
    const parts = line.split(/[|@–—]/).map((p) => p.trim()).filter(Boolean)
    if (parts.length >= 2) {
      experience.push({
        title: parts[0].slice(0, 150),
        company: parts[1].slice(0, 150),
        location: (parts[2] || '').slice(0, 120),
        startDate: '',
        endDate: /present|current/i.test(line) ? 'Present' : '',
        current: /present|current/i.test(line),
        description: '',
      })
    }
  }

  // Projects extraction
  const projects = []
  for (const line of sections.projects) {
    if (line.startsWith('-') || line.startsWith('•')) {
      if (projects.length > 0) {
        const last = projects[projects.length - 1]
        last.description = [last.description, line.replace(/^[-•]\s*/, '')]
          .filter(Boolean)
          .join(' ')
          .slice(0, 2000)
      }
      continue
    }
    const parts = line.split(/[|–—:]/).map((p) => p.trim()).filter(Boolean)
    if (parts.length >= 1 && parts[0].length >= 2) {
      const githubMatch = line.match(/https?:\/\/(?:www\.)?github\.com\/[^\s,)]+/i)
      const techMatches = knownSkills.filter((sk) =>
        line.toLowerCase().includes(sk.toLowerCase())
      )
      projects.push({
        title: parts[0].slice(0, 150),
        description: (parts.slice(1).join(' - ') || '').slice(0, 2000),
        technologies: techMatches,
        link: '',
        githubUrl: githubMatch ? githubMatch[0] : '',
      })
    }
  }

  // Certifications extraction
  const certifications = []
  for (const line of sections.certifications) {
    const clean = line.replace(/^[-•]\s*/, '')
    const parts = clean.split(/[|–—-]/).map((p) => p.trim()).filter(Boolean)
    if (parts.length >= 1 && parts[0].length >= 3) {
      const urlMatch = clean.match(/https?:\/\/[^\s,)]+/i)
      const yearMatch = clean.match(/(20\d{2})/)
      certifications.push({
        name: parts[0].slice(0, 200),
        issuer: (parts[1] || '').replace(/https?:\/\/\S+/gi, '').trim().slice(0, 200),
        issueDate: yearMatch ? yearMatch[1] : '',
        credentialUrl: urlMatch ? urlMatch[0] : '',
      })
    }
  }

  const linkedinMatch = text.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[^\s,)]+/i)
  const githubMatch = text.match(/https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9_-]+/i)

  return {
    personalInfo: {
      fullName: (sections.header[0] || '').slice(0, 80),
      headline: (sections.header[1] && !/@/.test(sections.header[1]) ? sections.header[1] : '').slice(0, 200),
      location: '',
      phone: (text.match(/(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3}\)?[\s-]?)\d{3}[\s-]?\d{4}/)?.[0] || '').slice(0, 30),
      about: '',
      linkedinUrl: linkedinMatch ? linkedinMatch[0] : '',
      githubUrl: githubMatch ? githubMatch[0] : '',
      portfolioUrl: '',
    },
    skills: skills.slice(0, 60),
    education: education.slice(0, 15),
    experience: experience.slice(0, 20),
    projects: projects.slice(0, 20),
    certifications: certifications.slice(0, 20),
    confidenceScores: {
      skills: skills.length > 0 ? 0.85 : 0.2,
      education: education.length > 0 ? 0.78 : 0.2,
      experience: experience.length > 0 ? 0.75 : 0.2,
      projects: projects.length > 0 ? 0.75 : 0.2,
      certifications: certifications.length > 0 ? 0.75 : 0.2,
    },
  }
}

/**
 * Default AI provider adapter (OpenAI-compatible JSON mode when API key is configured,
 * or deterministic local parser in non-production when no external API key is set).
 * Designed to plug cleanly into the Phase 4.7 LLM Gateway later.
 */
async function defaultProviderAdapter(sanitizedText, { timeoutMs = DEFAULT_AI_TIMEOUT_MS } = {}) {
  const apiKey = process.env.OPENAI_API_KEY || process.env.AI_PROVIDER_API_KEY
  const endpoint =
    process.env.AI_PROVIDER_URL || 'https://api.openai.com/v1/chat/completions'
  const model = process.env.AI_RESUME_PARSER_MODEL || 'gpt-4o-mini'

  if (!apiKey) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_FALLBACK_RESUME_PARSER !== 'true') {
      throw new AppError(
        'AI resume parsing provider is not configured on this server.',
        503,
        'AI_PROVIDER_NOT_CONFIGURED'
      )
    }
    return deterministicResumeFallbackParser(sanitizedText)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You are a strict resume parser. Extract ONLY facts explicitly present in the resume into a JSON object with keys: personalInfo, skills, education, experience, projects, certifications, confidenceScores (numbers 0..1 for skills, education, experience, projects, certifications). Never invent URLs, dates, or credentials.',
          },
          {
            role: 'user',
            content: sanitizedText,
          },
        ],
      }),
      signal: controller.signal,
    })

    if (response.status === 429) {
      throw new AppError(
        'AI resume parsing rate limit reached. Please try again in a few moments.',
        429,
        'AI_RATE_LIMITED'
      )
    }

    if (!response.ok) {
      throw new AppError(
        'AI resume parsing provider is temporarily unavailable.',
        502,
        'AI_PROVIDER_UNAVAILABLE'
      )
    }

    const payload = await response.json()
    return payload?.choices?.[0]?.message?.content || ''
  } catch (err) {
    if (err instanceof AppError) throw err
    if (err?.name === 'AbortError') {
      throw new AppError('AI resume parsing request timed out.', 504, 'AI_PROVIDER_TIMEOUT')
    }
    throw new AppError(
      'Unable to reach AI resume parsing provider.',
      502,
      'AI_PROVIDER_UNAVAILABLE'
    )
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Invoke AI provider on extracted resume text, apply safe JSON recovery if needed,
 * and strictly validate output against Zod schema.
 */
export async function parseResumeWithAi(
  extractedText,
  { providerAdapter = defaultProviderAdapter, timeoutMs = DEFAULT_AI_TIMEOUT_MS } = {}
) {
  if (!extractedText || typeof extractedText !== 'string' || !extractedText.trim()) {
    throw new AppError(
      'No readable text could be extracted from the resume.',
      400,
      'EMPTY_EXTRACTED_TEXT'
    )
  }

  let rawResponse
  try {
    rawResponse = await providerAdapter(extractedText, { timeoutMs })
  } catch (err) {
    if (err instanceof AppError) throw err
    if (err?.name === 'AbortError' || /timeout/i.test(err?.message || '')) {
      throw new AppError('AI resume parsing request timed out.', 504, 'AI_PROVIDER_TIMEOUT')
    }
    throw new AppError(
      'AI resume parsing provider failed to process the document.',
      502,
      'AI_PROVIDER_FAILED'
    )
  }

  const recovered = tryRecoverJson(rawResponse)
  if (!recovered) {
    throw new AppError(
      'AI provider returned malformed JSON that could not be parsed.',
      502,
      'AI_MALFORMED_JSON'
    )
  }

  const validated = parsedResumeOutputSchema.safeParse(recovered)
  if (!validated.success) {
    throw new AppError(
      'AI parser output did not match the required structured resume schema.',
      502,
      'AI_SCHEMA_VALIDATION_FAILED'
    )
  }

  return validated.data
}

// ============================================================================
// Persistence Helpers (MongoDB primary + non-production memory fallback)
// ============================================================================

async function createParseJobRecord(record) {
  assertProductionDatabase()
  if (isDatabaseConnected()) {
    const doc = await ResumeParseJob.create(record)
    return doc.toJSON()
  }
  const now = new Date().toISOString()
  const stored = { ...record, createdAt: now, updatedAt: now }
  memoryParseJobs.set(record.id, stored)
  return { ...stored }
}

async function updateParseJobRecord(id, updates, session = null) {
  assertProductionDatabase()
  if (isDatabaseConnected()) {
    const opts = { new: true }
    if (session) opts.session = session
    const doc = await ResumeParseJob.findOneAndUpdate({ id }, { $set: updates }, opts).lean()
    return doc
  }
  const existing = memoryParseJobs.get(id)
  if (!existing) return null
  const updated = { ...existing, ...updates, updatedAt: new Date().toISOString() }
  memoryParseJobs.set(id, updated)
  return { ...updated }
}

export async function getParseJobForUser(userId, parseJobId) {
  assertProductionDatabase()
  if (!userId || !parseJobId) return null

  if (isDatabaseConnected()) {
    return ResumeParseJob.findOne({ id: parseJobId, userId }).lean()
  }
  const found = memoryParseJobs.get(parseJobId)
  if (!found || found.userId !== userId) return null
  return { ...found }
}

/**
 * Orchestrate full resume parse job lifecycle:
 * queued -> processing -> parsed (or failed).
 * Never mutates StudentProfile.
 */
export async function orchestrateResumeParse({
  userId,
  resume,
  providerAdapter = defaultProviderAdapter,
}) {
  assertProductionDatabase()

  const parseJobId = `rpj-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
  await createParseJobRecord({
    id: parseJobId,
    userId,
    resumeId: resume.id,
    status: 'queued',
    rawTextHash: '',
    warnings: [],
    errorMessage: null,
  })

  try {
    await updateParseJobRecord(parseJobId, { status: 'processing' })

    const buffer = await cloudinaryService.downloadBuffer(resume.publicId, 'raw')
    const extraction = await extractResumeText(buffer, resume.fileType || '')
    const rawTextHash = computeTextHash(extraction.extractedText)

    if (extraction.characterCount < MIN_MEANINGFUL_PDF_CHARS) {
      const scannedMsg =
        extraction.warnings[0] ||
        'Insufficient readable text extracted from resume (scanned or empty document).'
      const failedJob = await updateParseJobRecord(parseJobId, {
        status: 'failed',
        rawTextHash,
        warnings: extraction.warnings,
        errorMessage: scannedMsg,
      })
      return failedJob
    }

    const parsed = await parseResumeWithAi(extraction.extractedText, { providerAdapter })

    const parsedJob = await updateParseJobRecord(parseJobId, {
      status: 'parsed',
      rawTextHash,
      extractedData: {
        personalInfo: parsed.personalInfo || {},
        skills: parsed.skills || [],
        education: parsed.education || [],
        experience: parsed.experience || [],
        projects: parsed.projects || [],
        certifications: parsed.certifications || [],
      },
      confidenceScores: parsed.confidenceScores,
      warnings: extraction.warnings,
      errorMessage: null,
    })

    logger.info('Resume parse job completed', {
      parseJobId,
      userId,
      resumeId: resume.id,
      status: 'parsed',
      characterCount: extraction.characterCount,
    })

    return parsedJob
  } catch (err) {
    const safeError =
      err instanceof AppError
        ? err.message
        : 'Resume parsing encountered an unexpected processing error.'
    await updateParseJobRecord(parseJobId, {
      status: 'failed',
      errorMessage: safeError,
    })
    logger.warn('Resume parse job failed', {
      parseJobId,
      userId,
      resumeId: resume.id,
      code: err?.code || 'PARSE_FAILED',
    })
    throw err instanceof AppError
      ? err
      : new AppError(safeError, 500, 'RESUME_PARSE_FAILED')
  }
}

// ============================================================================
// Deliberate, Non-Destructive Profile Merge Helpers
// ============================================================================

function mergeUniqueStrings(existing = [], incoming = []) {
  const result = [...existing]
  const seen = new Set(existing.map((s) => String(s).trim().toLowerCase()))
  for (const item of incoming) {
    const clean = String(item || '').trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      result.push(clean)
    }
  }
  return result
}

function mergeUniqueObjects(existing = [], incoming = [], keyFn) {
  const result = [...existing]
  const seen = new Set(existing.map((item) => keyFn(item).toLowerCase()))
  for (const item of incoming) {
    const key = keyFn(item).toLowerCase()
    if (key && !seen.has(key)) {
      seen.add(key)
      result.push(item)
    }
  }
  return result
}

/**
 * Atomically merge human-approved extracted data into StudentProfile and mark
 * the ResumeParseJob as verified.
 */
export async function applyVerifiedParseJob({ userId, parseJobId, approvedPayload }) {
  assertProductionDatabase()

  const validated = applyParsedProfileSchema.safeParse(approvedPayload)
  if (!validated.success) {
    const firstMsg = validated.error.issues?.[0]?.message || 'Invalid merge payload.'
    throw new AppError(firstMsg, 400, 'VALIDATION_ERROR')
  }

  const job = await getParseJobForUser(userId, parseJobId)
  if (!job) {
    throw new AppError('Resume parse job not found.', 404, 'PARSE_JOB_NOT_FOUND')
  }

  if (job.status === 'verified') {
    throw new AppError(
      'This resume parse job has already been verified and applied to your profile.',
      409,
      'PARSE_JOB_ALREADY_VERIFIED'
    )
  }

  if (job.status !== 'parsed') {
    throw new AppError(
      `Cannot apply parse job in "${job.status}" state. Only parsed jobs can be applied.`,
      400,
      'PARSE_JOB_NOT_READY'
    )
  }

  const { selectedSections, data } = validated.data
  const currentProfile = await studentStore.getProfile(userId)
  const updates = {}

  if (selectedSections.includes('personalInfo') && data.personalInfo) {
    const pi = data.personalInfo
    if (pi.headline) updates.headline = pi.headline
    if (pi.location) updates.location = pi.location
    if (pi.phone) updates.phone = pi.phone
    if (pi.about) updates.about = pi.about
    if (pi.linkedinUrl) updates.linkedinUrl = pi.linkedinUrl
    if (pi.githubUrl) updates.githubUrl = pi.githubUrl
    if (pi.portfolioUrl) updates.portfolioUrl = pi.portfolioUrl
  }

  if (selectedSections.includes('skills') && Array.isArray(data.skills)) {
    updates.skills = mergeUniqueStrings(currentProfile.skills || [], data.skills).slice(0, 80)
  }

  if (selectedSections.includes('education') && Array.isArray(data.education)) {
    updates.education = mergeUniqueObjects(
      currentProfile.education || [],
      data.education,
      (e) => `${e.institution || ''}|${e.degree || ''}|${e.endYear || ''}`
    )
  }

  if (selectedSections.includes('experience') && Array.isArray(data.experience)) {
    updates.experience = mergeUniqueObjects(
      currentProfile.experience || [],
      data.experience,
      (e) => `${e.company || ''}|${e.title || ''}|${e.startDate || ''}`
    )
  }

  if (selectedSections.includes('projects') && Array.isArray(data.projects)) {
    updates.projects = mergeUniqueObjects(
      currentProfile.projects || [],
      data.projects,
      (p) => `${p.title || ''}`
    )
  }

  if (selectedSections.includes('certifications') && Array.isArray(data.certifications)) {
    updates.certifications = mergeUniqueObjects(
      currentProfile.certifications || [],
      data.certifications,
      (c) => `${c.name || ''}|${c.issuer || ''}`
    )
  }

  const mergedCandidate = { ...currentProfile, ...updates }
  const intelligence = enrichProfile(mergedCandidate, {
    incomingSkills:
      selectedSections.includes('skills') && Array.isArray(data.skills) ? data.skills : null,
    skillSource: 'parsed',
    skillVerified: false,
  })
  Object.assign(updates, intelligence)

  const verifiedAt = new Date()

  if (isDatabaseConnected()) {
    const result = await runInTransaction(async (session) => {
      const updatedProfile = await StudentProfile.findOneAndUpdate(
        { userId },
        { $set: updates },
        { new: true, upsert: true, session }
      ).lean()

      const updatedJob = await ResumeParseJob.findOneAndUpdate(
        { id: parseJobId, userId, status: 'parsed' },
        { $set: { status: 'verified', verifiedAt } },
        { new: true, session }
      ).lean()

      if (!updatedJob) {
        throw new AppError(
          'This resume parse job has already been verified and applied to your profile.',
          409,
          'PARSE_JOB_ALREADY_VERIFIED'
        )
      }

      return { profile: updatedProfile, parseJob: updatedJob }
    })

    return result
  }

  // Non-production local memory mode
  const updatedProfile = await studentStore.updateProfile(userId, updates, {
    allowCalculatedFields: true,
    skillSource: 'parsed',
    skillVerified: false,
  })
  const updatedJob = await updateParseJobRecord(parseJobId, {
    status: 'verified',
    verifiedAt: verifiedAt.toISOString(),
  })
  return { profile: updatedProfile, parseJob: updatedJob }
}
