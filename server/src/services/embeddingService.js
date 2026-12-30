import crypto from 'crypto'
import { StudentProfile } from '../models/StudentProfile.js'
import { Job } from '../models/Job.js'
import { isDatabaseConnected } from '../config/database.js'
import { logger } from '../utils/logger.js'

export const EMBEDDING_MODELS = Object.freeze({
  openai: {
    provider: 'openai',
    model: 'text-embedding-3-small',
    dimensions: 1536,
    endpoint: 'https://api.openai.com/v1/embeddings',
  },
  gemini: {
    provider: 'gemini',
    model: 'text-embedding-004',
    dimensions: 768,
    endpointBase: 'https://generativelanguage.googleapis.com/v1beta/models',
  },
})

export const MAX_EMBEDDING_INPUT_CHARS = 12000
const DEFAULT_TIMEOUT_MS = 12000
const DEFAULT_MAX_RETRIES = 2

// Deduplicate concurrent in-flight refresh requests for identical content
const inFlightRefreshes = new Map()

/**
 * Detect configured embedding provider from environment variables without exposing secrets.
 */
export function getEmbeddingProviderConfig(env = process.env) {
  const requested = String(env.EMBEDDING_PROVIDER || 'auto').trim().toLowerCase()
  if (requested === 'none') {
    return { configured: false, provider: null, model: null, dimensions: null, apiKey: null }
  }

  const openaiKey = String(env.OPENAI_API_KEY || env.AI_PROVIDER_API_KEY || '').trim()
  const geminiKey = String(env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY || '').trim()

  if (requested === 'openai' || (requested === 'auto' && openaiKey)) {
    if (!openaiKey) {
      return { configured: false, provider: 'openai', model: null, dimensions: null, apiKey: null }
    }
    const model = String(env.EMBEDDING_MODEL || EMBEDDING_MODELS.openai.model).trim()
    return {
      configured: true,
      provider: 'openai',
      model,
      dimensions: model === 'text-embedding-3-large' ? 3072 : EMBEDDING_MODELS.openai.dimensions,
      apiKey: openaiKey,
    }
  }

  if (requested === 'gemini' || (requested === 'auto' && geminiKey)) {
    if (!geminiKey) {
      return { configured: false, provider: 'gemini', model: null, dimensions: null, apiKey: null }
    }
    const model = String(env.EMBEDDING_MODEL || EMBEDDING_MODELS.gemini.model).trim()
    return {
      configured: true,
      provider: 'gemini',
      model,
      dimensions: EMBEDDING_MODELS.gemini.dimensions,
      apiKey: geminiKey,
    }
  }

  return { configured: false, provider: null, model: null, dimensions: null, apiKey: null }
}

/**
 * Normalize and bound text before embedding generation or content hashing.
 */
export function normalizeEmbeddingText(text) {
  if (typeof text !== 'string') return ''
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_EMBEDDING_INPUT_CHARS)
}

/**
 * Stable SHA-256 hash of canonical embedding text for stale detection.
 */
export function computeEmbeddingContentHash(text) {
  const normalized = normalizeEmbeddingText(text)
  if (!normalized) return null
  return crypto.createHash('sha256').update(normalized).digest('hex')
}

/**
 * Validate vector elements are finite numbers matching expected dimensions.
 */
export function validateEmbeddingVector(vector, expectedDimensions = null) {
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error('Embedding provider returned an empty or invalid vector.')
  }
  if (expectedDimensions && vector.length !== expectedDimensions) {
    throw new Error(
      `Embedding dimension mismatch: expected ${expectedDimensions}, received ${vector.length}.`
    )
  }
  for (let i = 0; i < vector.length; i += 1) {
    if (typeof vector[i] !== 'number' || !Number.isFinite(vector[i])) {
      throw new Error(`Embedding vector contains non-finite value at index ${i}.`)
    }
  }
  return vector
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error(`Embedding provider request timed out after ${timeoutMs}ms.`)
      timeoutErr.code = 'EMBEDDING_TIMEOUT'
      timeoutErr.retryable = true
      throw timeoutErr
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

async function callOpenAiEmbeddings(text, config, timeoutMs) {
  const response = await fetchWithTimeout(
    EMBEDDING_MODELS.openai.endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        input: text,
      }),
    },
    timeoutMs
  )

  if (response.status === 429) {
    const err = new Error('Embedding provider rate limit exceeded (HTTP 429).')
    err.code = 'EMBEDDING_RATE_LIMITED'
    err.retryable = true
    throw err
  }

  if (!response.ok) {
    const err = new Error(`OpenAI embedding request failed with HTTP ${response.status}.`)
    err.code = 'EMBEDDING_PROVIDER_ERROR'
    err.retryable = response.status >= 500
    throw err
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new Error('Malformed JSON response from OpenAI embedding provider.')
  }

  const embedding = body?.data?.[0]?.embedding
  validateEmbeddingVector(embedding, config.dimensions)
  return {
    embedding,
    model: body?.model || config.model,
    dimensions: embedding.length,
    provider: 'openai',
  }
}

async function callGeminiEmbeddings(text, config, timeoutMs) {
  const url = `${EMBEDDING_MODELS.gemini.endpointBase}/${encodeURIComponent(config.model)}:embedContent?key=${encodeURIComponent(config.apiKey)}`
  const response = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: `models/${config.model}`,
        content: {
          parts: [{ text }],
        },
      }),
    },
    timeoutMs
  )

  if (response.status === 429) {
    const err = new Error('Embedding provider rate limit exceeded (HTTP 429).')
    err.code = 'EMBEDDING_RATE_LIMITED'
    err.retryable = true
    throw err
  }

  if (!response.ok) {
    const err = new Error(`Gemini embedding request failed with HTTP ${response.status}.`)
    err.code = 'EMBEDDING_PROVIDER_ERROR'
    err.retryable = response.status >= 500
    throw err
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new Error('Malformed JSON response from Gemini embedding provider.')
  }

  const embedding = body?.embedding?.values
  validateEmbeddingVector(embedding, config.dimensions)
  return {
    embedding,
    model: config.model,
    dimensions: embedding.length,
    provider: 'gemini',
  }
}

/**
 * Generate a dense vector embedding for cleaned text using the configured provider
 * (or an injected providerAdapter for deterministic tests / future Phase 4.7 llmGateway).
 * Never fabricates or returns random vectors when the provider is unavailable or fails.
 */
export async function generateEmbedding(
  rawText,
  {
    providerAdapter = null,
    env = process.env,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    retryBaseDelayMs = 200,
  } = {}
) {
  const text = normalizeEmbeddingText(rawText)
  if (!text) {
    throw new Error('Cannot generate embedding for empty input text.')
  }

  const contentHash = computeEmbeddingContentHash(text)

  if (typeof providerAdapter === 'function') {
    const result = await providerAdapter(text)
    if (!result || !Array.isArray(result.embedding)) {
      throw new Error('Embedding adapter returned a malformed response.')
    }
    const expectedDims = result.expectedDimensions || result.dimensions || null
    validateEmbeddingVector(result.embedding, expectedDims)
    return {
      embedding: result.embedding,
      model: result.model || 'custom-embedding-adapter',
      dimensions: result.embedding.length,
      provider: result.provider || 'custom',
      contentHash,
    }
  }

  const config = getEmbeddingProviderConfig(env)
  if (!config.configured) {
    const err = new Error(
      'Embedding provider is not configured. Set OPENAI_API_KEY or GEMINI_API_KEY to enable semantic embeddings.'
    )
    err.code = 'EMBEDDING_PROVIDER_UNCONFIGURED'
    throw err
  }

  let lastError = null
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const result =
        config.provider === 'gemini'
          ? await callGeminiEmbeddings(text, config, timeoutMs)
          : await callOpenAiEmbeddings(text, config, timeoutMs)
      return { ...result, contentHash }
    } catch (err) {
      lastError = err
      if (!err?.retryable || attempt >= maxRetries) {
        break
      }
      await sleep(retryBaseDelayMs * Math.pow(2, attempt))
    }
  }

  // Never include secrets in thrown/logged errors
  const safeMsg = String(lastError?.message || 'Embedding generation failed.').replace(
    /key=[^&\s]+/gi,
    'key=[REDACTED]'
  )
  const wrapped = new Error(safeMsg)
  wrapped.code = lastError?.code || 'EMBEDDING_GENERATION_FAILED'
  throw wrapped
}

function pushUniqueSegment(segments, seen, label, value) {
  const clean = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (!clean) return
  const key = `${label}:${clean.toLowerCase()}`
  if (seen.has(key)) return
  seen.add(key)
  segments.push(`${label}: ${clean}`)
}

/**
 * Build canonical, PII-safe text representation of a StudentProfile for semantic embedding.
 * Excludes passwords, tokens, email, phone, and empty/duplicate fields.
 */
export function buildStudentProfileText(profile = {}) {
  if (!profile || typeof profile !== 'object') return ''
  const segments = []
  const seen = new Set()

  pushUniqueSegment(segments, seen, 'Headline', profile.headline)
  pushUniqueSegment(segments, seen, 'Summary', profile.about)

  if (profile.primaryDomain && profile.primaryDomain !== 'Other') {
    pushUniqueSegment(segments, seen, 'Primary Domain', profile.primaryDomain)
  }

  // Skills (prefer normalized canonical names, fall back to flat skills[])
  const skillNames = Array.from(
    new Set(
      (Array.isArray(profile.normalizedSkills) && profile.normalizedSkills.length > 0
        ? profile.normalizedSkills.map((s) => s?.canonicalName || s?.rawName)
        : Array.isArray(profile.skills)
        ? profile.skills
        : []
      )
        .map((s) => String(s || '').trim())
        .filter(Boolean)
    )
  )
  if (skillNames.length > 0) {
    pushUniqueSegment(segments, seen, 'Skills', skillNames.join(', '))
  }

  // Education
  const eduEntries = Array.isArray(profile.education) ? profile.education : []
  const eduLines = eduEntries
    .map((e) =>
      [e?.degree, e?.fieldOfStudy, e?.institution]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
        .join(' - ')
    )
    .filter(Boolean)
  if (eduLines.length > 0) {
    pushUniqueSegment(segments, seen, 'Education', Array.from(new Set(eduLines)).join('; '))
  } else if (profile.degree || profile.college) {
    const fallbackEdu = [profile.degree, profile.college].filter(Boolean).join(' - ')
    pushUniqueSegment(segments, seen, 'Education', fallbackEdu)
  }

  // Experience
  const expEntries = Array.isArray(profile.experience) ? profile.experience : []
  const expLines = expEntries
    .map((e) => {
      const header = [e?.title || e?.role, e?.company]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
        .join(' at ')
      const desc = String(e?.description || '').trim()
      return [header, desc].filter(Boolean).join(': ')
    })
    .filter(Boolean)
  if (expLines.length > 0) {
    pushUniqueSegment(segments, seen, 'Experience', Array.from(new Set(expLines)).join(' | '))
  }

  // Projects
  const projEntries = Array.isArray(profile.projects) ? profile.projects : []
  const projLines = projEntries
    .map((p) => {
      const title = String(p?.title || '').trim()
      const desc = String(p?.description || '').trim()
      const techs = (Array.isArray(p?.technologies) ? p.technologies : p?.skills || [])
        .map((t) => String(t || '').trim())
        .filter(Boolean)
      const techPart = techs.length > 0 ? `[${techs.join(', ')}]` : ''
      return [title, techPart, desc].filter(Boolean).join(' ')
    })
    .filter(Boolean)
  if (projLines.length > 0) {
    pushUniqueSegment(segments, seen, 'Projects', Array.from(new Set(projLines)).join(' | '))
  }

  // Certifications
  const certEntries = Array.isArray(profile.certifications) ? profile.certifications : []
  const certLines = certEntries
    .map((c) => [c?.name, c?.issuer].map((v) => String(v || '').trim()).filter(Boolean).join(' by '))
    .filter(Boolean)
  if (certLines.length > 0) {
    pushUniqueSegment(segments, seen, 'Certifications', Array.from(new Set(certLines)).join('; '))
  }

  return normalizeEmbeddingText(segments.join('\n'))
}

/**
 * Build canonical text representation of a Job posting for semantic embedding.
 * Excludes internal DB fields (_id, recruiterId, counts, etc.).
 */
export function buildJobText(job = {}) {
  if (!job || typeof job !== 'object') return ''
  const segments = []
  const seen = new Set()

  pushUniqueSegment(segments, seen, 'Job Title', job.title)
  pushUniqueSegment(segments, seen, 'Role Type', [job.type, job.arrangement].filter(Boolean).join(' / '))
  pushUniqueSegment(segments, seen, 'Experience Level', job.experience)
  pushUniqueSegment(segments, seen, 'Education Requirement', job.educationRequirement)
  pushUniqueSegment(segments, seen, 'Description', job.description)

  const mandatorySkills = Array.from(
    new Set((Array.isArray(job.skills) ? job.skills : []).map((s) => String(s || '').trim()).filter(Boolean))
  )
  if (mandatorySkills.length > 0) {
    pushUniqueSegment(segments, seen, 'Required Skills', mandatorySkills.join(', '))
  }

  const preferredSkills = Array.from(
    new Set(
      (Array.isArray(job.preferredSkills) ? job.preferredSkills : [])
        .map((s) => String(s || '').trim())
        .filter(Boolean)
    )
  )
  if (preferredSkills.length > 0) {
    pushUniqueSegment(segments, seen, 'Preferred Skills', preferredSkills.join(', '))
  }

  const reqs = Array.from(
    new Set((Array.isArray(job.requirements) ? job.requirements : []).map((r) => String(r || '').trim()).filter(Boolean))
  )
  if (reqs.length > 0) {
    pushUniqueSegment(segments, seen, 'Requirements', reqs.join('; '))
  }

  return normalizeEmbeddingText(segments.join('\n'))
}

export async function generateStudentEmbedding(profile, options = {}) {
  const text = buildStudentProfileText(profile)
  if (!text) {
    throw new Error('Student profile does not contain sufficient content to generate an embedding.')
  }
  return generateEmbedding(text, options)
}

export async function generateJobEmbedding(job, options = {}) {
  const text = buildJobText(job)
  if (!text) {
    throw new Error('Job posting does not contain sufficient content to generate an embedding.')
  }
  return generateEmbedding(text, options)
}

/**
 * Mathematically exact cosine similarity between two dense vectors.
 * - Identical non-zero vectors -> 1.0
 * - Orthogonal vectors -> 0.0
 * - Opposite vectors -> -1.0
 * - Zero vector -> 0.0 (safe, never NaN/Infinity)
 * - Throws on empty vectors, dimension mismatch, or non-finite values.
 */
export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecB.length === 0) {
    throw new Error('Cosine similarity requires two non-empty numeric arrays.')
  }
  if (vecA.length !== vecB.length) {
    throw new Error(`Vector dimension mismatch: ${vecA.length} vs ${vecB.length}.`)
  }

  let dot = 0
  let normA = 0
  let normB = 0

  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i]
    const b = vecB[i]
    if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) {
      throw new Error(`Vectors must contain only finite numbers (invalid value at index ${i}).`)
    }
    dot += a * b
    normA += a * a
    normB += b * b
  }

  if (normA === 0 || normB === 0) {
    return 0
  }

  const raw = dot / (Math.sqrt(normA) * Math.sqrt(normB))
  if (!Number.isFinite(raw)) return 0
  return Math.max(-1, Math.min(1, raw))
}

/**
 * Refresh a student's stored profile embedding if canonical content changed.
 * Preserves any previous valid embedding while marking it `stale` if the provider fails.
 */
export async function refreshStudentEmbedding(userId, options = {}) {
  if (!userId || !isDatabaseConnected()) return { status: 'skipped', reason: 'db_unavailable' }

  const profile = await StudentProfile.findOne({ userId }).select('+profileEmbedding').lean()
  if (!profile) return { status: 'skipped', reason: 'not_found' }

  const canonicalText = buildStudentProfileText(profile)
  const contentHash = computeEmbeddingContentHash(canonicalText)
  if (!contentHash) return { status: 'skipped', reason: 'empty_content' }

  const hasExistingVec = Array.isArray(profile.profileEmbedding) && profile.profileEmbedding.length > 0
  if (!options.force && hasExistingVec && profile.embeddingContentHash === contentHash && profile.embeddingStatus === 'fresh') {
    return { status: 'unchanged', contentHash }
  }

  const lockKey = `student:${userId}:${contentHash}`
  if (inFlightRefreshes.has(lockKey)) {
    return inFlightRefreshes.get(lockKey)
  }

  const task = (async () => {
    try {
      const result = await generateEmbedding(canonicalText, options)
      await StudentProfile.updateOne(
        { userId },
        {
          $set: {
            profileEmbedding: result.embedding,
            embeddingModel: result.model,
            embeddingDimensions: result.dimensions,
            embeddingContentHash: result.contentHash,
            embeddingStatus: 'fresh',
            embeddingUpdatedAt: new Date(),
          },
        }
      )
      return { status: 'updated', model: result.model, dimensions: result.dimensions, contentHash: result.contentHash }
    } catch (err) {
      // Preserve previous vector if present, but mark as stale so matcher never silently treats it as fresh
      await StudentProfile.updateOne(
        { userId },
        {
          $set: {
            embeddingStatus: hasExistingVec ? 'stale' : 'failed',
          },
        }
      ).catch(() => {})
      if (err?.code !== 'EMBEDDING_PROVIDER_UNCONFIGURED') {
        logger.warn('[EmbeddingService] Student embedding refresh failed', {
          userId,
          code: err?.code || 'UNKNOWN',
        })
      }
      return { status: hasExistingVec ? 'stale' : 'failed', error: err?.message }
    } finally {
      inFlightRefreshes.delete(lockKey)
    }
  })()

  inFlightRefreshes.set(lockKey, task)
  return task
}

/**
 * Refresh a job's stored embedding if canonical content changed.
 * Preserves any previous valid embedding while marking it `stale` if the provider fails.
 */
export async function refreshJobEmbedding(jobId, options = {}) {
  if (!jobId || !isDatabaseConnected()) return { status: 'skipped', reason: 'db_unavailable' }

  const job = await Job.findOne({ id: jobId }).select('+jobEmbedding').lean()
  if (!job) return { status: 'skipped', reason: 'not_found' }

  const canonicalText = buildJobText(job)
  const contentHash = computeEmbeddingContentHash(canonicalText)
  if (!contentHash) return { status: 'skipped', reason: 'empty_content' }

  const hasExistingVec = Array.isArray(job.jobEmbedding) && job.jobEmbedding.length > 0
  if (!options.force && hasExistingVec && job.embeddingContentHash === contentHash && job.embeddingStatus === 'fresh') {
    return { status: 'unchanged', contentHash }
  }

  const lockKey = `job:${jobId}:${contentHash}`
  if (inFlightRefreshes.has(lockKey)) {
    return inFlightRefreshes.get(lockKey)
  }

  const task = (async () => {
    try {
      const result = await generateEmbedding(canonicalText, options)
      await Job.updateOne(
        { id: jobId },
        {
          $set: {
            jobEmbedding: result.embedding,
            embeddingModel: result.model,
            embeddingDimensions: result.dimensions,
            embeddingContentHash: result.contentHash,
            embeddingStatus: 'fresh',
            embeddingUpdatedAt: new Date(),
          },
        }
      )
      return { status: 'updated', model: result.model, dimensions: result.dimensions, contentHash: result.contentHash }
    } catch (err) {
      await Job.updateOne(
        { id: jobId },
        {
          $set: {
            embeddingStatus: hasExistingVec ? 'stale' : 'failed',
          },
        }
      ).catch(() => {})
      if (err?.code !== 'EMBEDDING_PROVIDER_UNCONFIGURED') {
        logger.warn('[EmbeddingService] Job embedding refresh failed', {
          jobId,
          code: err?.code || 'UNKNOWN',
        })
      }
      return { status: hasExistingVec ? 'stale' : 'failed', error: err?.message }
    } finally {
      inFlightRefreshes.delete(lockKey)
    }
  })()

  inFlightRefreshes.set(lockKey, task)
  return task
}

const STUDENT_EMBEDDING_FIELDS = new Set([
  'headline',
  'about',
  'skills',
  'normalizedSkills',
  'education',
  'projects',
  'experience',
  'certifications',
  'degree',
  'college',
])

const JOB_EMBEDDING_FIELDS = new Set([
  'title',
  'description',
  'requirements',
  'skills',
  'preferredSkills',
  'experience',
  'educationRequirement',
  'arrangement',
  'type',
])

/**
 * Non-blocking background refresh trigger (compatible with future Phase 5.2 BullMQ migration).
 * Only triggers when meaningful embedding fields were modified and a provider is configured.
 */
export function scheduleStudentEmbeddingRefresh(userId, updatedFields = null) {
  if (!userId || process.env.NODE_ENV === 'test') return
  if (updatedFields && !Object.keys(updatedFields).some((k) => STUDENT_EMBEDDING_FIELDS.has(k))) {
    return
  }
  const config = getEmbeddingProviderConfig()
  if (!config.configured) return

  setImmediate(() => {
    refreshStudentEmbedding(userId).catch(() => {})
  })
}

export function scheduleJobEmbeddingRefresh(jobId, updatedFields = null) {
  if (!jobId || process.env.NODE_ENV === 'test') return
  if (updatedFields && !Object.keys(updatedFields).some((k) => JOB_EMBEDDING_FIELDS.has(k))) {
    return
  }
  const config = getEmbeddingProviderConfig()
  if (!config.configured) return

  setImmediate(() => {
    refreshJobEmbedding(jobId).catch(() => {})
  })
}
