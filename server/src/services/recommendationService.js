import crypto from 'crypto'
import { Job } from '../models/Job.js'
import { StudentProfile } from '../models/StudentProfile.js'
import { Application } from '../models/Application.js'
import {
  RecommendationFeedback,
  RECOMMENDATION_ACTIONS,
  DISMISS_REASONS,
} from '../models/RecommendationFeedback.js'
import { isDatabaseConnected } from '../config/database.js'
import { computeMatch } from './semanticMatcherService.js'
import {
  initializeTaxonomyCache,
  resolveSkillSync,
  normalizeSkillName,
} from './skillTaxonomyService.js'
import { AppError } from '../utils/AppError.js'

export const RECOMMENDATION_CONFIG = Object.freeze({
  maxCandidates: 50,
  freshnessHalfLifeDays: 14,
  historyWindowDays: 90,
  maxHistoryEvents: 200,
  cacheTtlMs: 2 * 60 * 1000, // 2-minute student-scoped in-process cache (Phase 5.1 Redis-ready)
  weights: {
    semanticMatch: 0.72,
    freshness: 0.14,
    behavioral: 0.14,
    maxDismissalPenalty: 15,
  },
})

// Student-scoped in-process recommendation cache (compatible with future Phase 5.1 Redis)
const recommendationCache = new Map()

export function invalidateStudentRecommendationCache(userId) {
  if (!userId) return
  for (const key of recommendationCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      recommendationCache.delete(key)
    }
  }
}

export function clearAllRecommendationCaches() {
  recommendationCache.clear()
}

function isJobExpired(job, now = new Date()) {
  if (!job?.closesOn) return false
  const parsed = new Date(job.closesOn)
  if (Number.isNaN(parsed.getTime())) return false
  return parsed.getTime() < now.getTime()
}

function isColdStartProfile(profile) {
  if (!profile) return true
  const hasSkills =
    (Array.isArray(profile.normalizedSkills) && profile.normalizedSkills.length > 0) ||
    (Array.isArray(profile.skills) && profile.skills.length > 0)
  const hasProjects = Array.isArray(profile.projects) && profile.projects.length > 0
  const hasExperience = Array.isArray(profile.experience) && profile.experience.length > 0
  const hasResume = Boolean(profile.resumeUploaded) || (Array.isArray(profile.resumes) && profile.resumes.length > 0)
  const hasEmbedding =
    Array.isArray(profile.profileEmbedding) &&
    profile.profileEmbedding.length > 0 &&
    profile.embeddingStatus === 'fresh'

  return !hasSkills && !hasProjects && !hasExperience && !hasResume && !hasEmbedding
}

/**
 * Bulk-load student profile, applied job IDs, saved job IDs, and recent feedback
 * without N+1 queries.
 */
export async function getStudentRecommendationContext(userId) {
  if (!isDatabaseConnected() || !userId) {
    return {
      profile: null,
      appliedJobIds: new Set(),
      savedJobIds: new Set(),
      dismissedJobIds: new Set(),
      feedbackEvents: [],
      interactedJobsMap: new Map(),
    }
  }

  const cutoffDate = new Date(Date.now() - RECOMMENDATION_CONFIG.historyWindowDays * 24 * 60 * 60 * 1000)

  const [profile, applications, feedbackEvents] = await Promise.all([
    StudentProfile.findOne({ userId }).select('+profileEmbedding').lean(),
    Application.find({ studentId: userId }, { jobId: 1 }).lean(),
    RecommendationFeedback.find({
      userId,
      action: { $in: ['click', 'save', 'apply', 'dismiss'] },
      createdAt: { $gte: cutoffDate },
    })
      .sort({ createdAt: -1 })
      .limit(RECOMMENDATION_CONFIG.maxHistoryEvents)
      .lean(),
  ])

  const appliedJobIds = new Set(applications.map((a) => String(a.jobId)))
  const savedJobIds = new Set((profile?.savedJobs || []).map((id) => String(id)))
  const dismissedJobIds = new Set()
  const interactedJobIds = new Set([...appliedJobIds, ...savedJobIds])

  for (const ev of feedbackEvents) {
    if (ev.action === 'dismiss') {
      dismissedJobIds.add(String(ev.jobId))
    }
    if (ev.action === 'apply') {
      appliedJobIds.add(String(ev.jobId))
    }
    if (ev.action === 'save' || ev.action === 'click' || ev.action === 'dismiss') {
      interactedJobIds.add(String(ev.jobId))
    }
  }

  // Bulk fetch minimal metadata for interacted jobs to power behavioral boost & dismissal signals
  let interactedJobsMap = new Map()
  if (interactedJobIds.size > 0) {
    const refJobs = await Job.find(
      { id: { $in: Array.from(interactedJobIds) } },
      { id: 1, title: 1, skills: 1, arrangement: 1, type: 1 }
    ).lean()
    interactedJobsMap = new Map(refJobs.map((j) => [String(j.id), j]))
  }

  return {
    profile,
    appliedJobIds,
    savedJobIds,
    dismissedJobIds,
    feedbackEvents,
    interactedJobsMap,
  }
}

/**
 * Stage 1A: MongoDB Atlas $vectorSearch retrieval adapter.
 * Only executes when ATLAS_VECTOR_SEARCH_ENABLED === 'true' and a fresh student embedding exists.
 */
export async function retrieveVectorCandidates(studentProfile, { excludeJobIds = [], limit = RECOMMENDATION_CONFIG.maxCandidates } = {}) {
  if (process.env.ATLAS_VECTOR_SEARCH_ENABLED !== 'true') {
    return { supported: false, candidates: [] }
  }

  const vec = studentProfile?.profileEmbedding
  if (!Array.isArray(vec) || vec.length === 0 || studentProfile?.embeddingStatus !== 'fresh') {
    return { supported: false, candidates: [] }
  }

  try {
    const safeLimit = Math.min(RECOMMENDATION_CONFIG.maxCandidates, Math.max(1, limit))
    const pipeline = [
      {
        $vectorSearch: {
          index: 'job_embedding_idx',
          path: 'jobEmbedding',
          queryVector: vec,
          numCandidates: Math.min(200, safeLimit * 3),
          limit: safeLimit,
          filter: {
            status: 'Active',
          },
        },
      },
      {
        $match: {
          isArchived: { $ne: true },
          deletedAt: null,
          ...(excludeJobIds.length > 0 ? { id: { $nin: excludeJobIds } } : {}),
        },
      },
      {
        $addFields: {
          vectorSearchScore: { $meta: 'vectorSearchScore' },
        },
      },
    ]

    const candidates = await Job.aggregate(pipeline)
    return { supported: true, candidates }
  } catch {
    // Gracefully fall back if $vectorSearch is unsupported on this MongoDB tier
    return { supported: false, candidates: [] }
  }
}

/**
 * Stage 1B: Deterministic Local/Standard MongoDB Fallback Candidate Retrieval.
 * Caps candidates at 50 active, non-expired, non-applied, non-dismissed jobs.
 */
export async function retrieveFallbackCandidates(
  studentProfile,
  { excludeJobIds = [], filters = {}, limit = RECOMMENDATION_CONFIG.maxCandidates } = {}
) {
  const safeLimit = Math.min(RECOMMENDATION_CONFIG.maxCandidates, Math.max(1, limit))
  const query = {
    status: 'Active',
    isArchived: { $ne: true },
    deletedAt: null,
  }

  if (excludeJobIds.length > 0) {
    query.id = { $nin: excludeJobIds }
  }

  if (filters.type && filters.type !== 'all') {
    const types = String(filters.type)
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    if (types.length > 0) {
      query.type = { $in: types.map((t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) }
    }
  }

  if (filters.arrangement && filters.arrangement !== 'all') {
    const arrs = String(filters.arrangement)
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean)
    if (arrs.length > 0) {
      query.arrangement = {
        $in: arrs.map((a) => new RegExp(`^${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')),
      }
    }
  }

  if (filters.location && filters.location !== 'all') {
    const escapedLoc = String(filters.location).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (escapedLoc.toLowerCase() === 'remote') {
      query.$or = [{ arrangement: /^remote$/i }, { location: /remote/i }]
    } else {
      query.location = new RegExp(escapedLoc, 'i')
    }
  }

  if (filters.search && String(filters.search).trim()) {
    const escapedSearch = String(filters.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rx = new RegExp(escapedSearch, 'i')
    query.$and = [
      ...(query.$and || []),
      {
        $or: [{ title: rx }, { company: rx }, { description: rx }, { skills: rx }],
      },
    ]
  }

  const docs = await Job.find(query)
    .select('+jobEmbedding')
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean()

  const now = new Date()
  return docs.filter((job) => !isJobExpired(job, now))
}

/**
 * Unified Stage 1 Retrieval: attempts Atlas $vectorSearch when explicitly enabled,
 * otherwise uses deterministic MongoDB candidate retrieval (<= 50 active jobs).
 */
export async function retrieveCandidateJobs(studentProfile, options = {}) {
  const vectorRes = await retrieveVectorCandidates(studentProfile, options)
  if (vectorRes.supported && vectorRes.candidates.length > 0) {
    const now = new Date()
    const filtered = vectorRes.candidates.filter((j) => !isJobExpired(j, now))
    return { retrievalMode: 'atlas_vector_search', candidates: filtered }
  }

  const fallbackCandidates = await retrieveFallbackCandidates(studentProfile, options)
  return { retrievalMode: 'mongodb_fallback', candidates: fallbackCandidates }
}

/**
 * Exponential time-decay freshness score (0–100) with 14-day half-life.
 * Handles missing or future timestamps safely.
 */
export function calculateFreshnessScore(job, now = new Date()) {
  if (!job?.createdAt) return 50
  const created = new Date(job.createdAt)
  if (Number.isNaN(created.getTime())) return 50

  const ageMs = now.getTime() - created.getTime()
  if (ageMs <= 0) return 100 // Future or just-posted timestamp clamped safely to 100

  const ageDays = ageMs / (1000 * 60 * 60 * 24)
  const decay = Math.exp((-Math.LN2 * ageDays) / RECOMMENDATION_CONFIG.freshnessHalfLifeDays)
  return Math.max(0, Math.min(100, Math.round(decay * 100)))
}

function extractCanonicalSkillSet(skills = []) {
  const set = new Set()
  for (const raw of skills || []) {
    const resolved = resolveSkillSync(raw, { allowFuzzy: false })
    const key = resolved.skill ? resolved.skill.slug : normalizeSkillName(raw)
    if (key) set.add(key)
  }
  return set
}

/**
 * Behavioral boost (0–100) derived strictly from the authenticated student's own
 * saved, applied, and clicked jobs. Clicks carry light weight (0.25x); saves/applies carry 1.0x.
 */
export function calculateBehavioralScore(job, { savedJobIds = new Set(), appliedJobIds = new Set(), feedbackEvents = [], interactedJobsMap = new Map() } = {}) {
  const positiveWeights = new Map()

  const addPositiveJob = (jobId, weight) => {
    const refJob = interactedJobsMap.get(String(jobId))
    if (!refJob) return
    const skills = extractCanonicalSkillSet(refJob.skills)
    for (const sk of skills) {
      positiveWeights.set(`skill:${sk}`, (positiveWeights.get(`skill:${sk}`) || 0) + weight)
    }
    if (refJob.arrangement) {
      const key = `arr:${String(refJob.arrangement).toLowerCase()}`
      positiveWeights.set(key, (positiveWeights.get(key) || 0) + weight * 0.5)
    }
  }

  for (const id of savedJobIds) addPositiveJob(id, 1.0)
  for (const id of appliedJobIds) addPositiveJob(id, 1.0)
  for (const ev of feedbackEvents) {
    if (ev.action === 'click') addPositiveJob(ev.jobId, 0.25)
  }

  if (positiveWeights.size === 0) return null // No behavioral history yet

  const candidateSkills = extractCanonicalSkillSet(job?.skills)
  let signal = 0
  let maxPossible = 0

  for (const sk of candidateSkills) {
    maxPossible += 1.0
    const w = positiveWeights.get(`skill:${sk}`) || 0
    if (w > 0) signal += Math.min(1.0, w / 2)
  }

  if (job?.arrangement) {
    maxPossible += 0.5
    const arrW = positiveWeights.get(`arr:${String(job.arrangement).toLowerCase()}`) || 0
    if (arrW > 0) signal += Math.min(0.5, arrW / 2)
  }

  if (maxPossible === 0) return null
  return Math.max(0, Math.min(100, Math.round((signal / maxPossible) * 100)))
}

/**
 * Modest capped dismissal penalty (0–15 points) only when >= 2 dismissed jobs share
 * overlapping skill patterns. Never penalizes an entire category from a single dismissal.
 */
export function calculateDismissalPenalty(job, { dismissedJobIds = new Set(), interactedJobsMap = new Map() } = {}) {
  if (!dismissedJobIds || dismissedJobIds.size < 2) return 0

  const dismissedSkillCounts = new Map()
  for (const id of dismissedJobIds) {
    const refJob = interactedJobsMap.get(String(id))
    if (!refJob) continue
    for (const sk of extractCanonicalSkillSet(refJob.skills)) {
      dismissedSkillCounts.set(sk, (dismissedSkillCounts.get(sk) || 0) + 1)
    }
  }

  const candidateSkills = extractCanonicalSkillSet(job?.skills)
  let repeatedOverlap = 0
  for (const sk of candidateSkills) {
    if ((dismissedSkillCounts.get(sk) || 0) >= 2) {
      repeatedOverlap += 1
    }
  }

  if (repeatedOverlap === 0) return 0
  return Math.min(RECOMMENDATION_CONFIG.weights.maxDismissalPenalty, repeatedOverlap * 5)
}

/**
 * Extract top 2–3 concise, data-grounded reasons for why a job was recommended.
 */
export function generateRecommendationReasons(studentProfile, job, matchResult, { isColdStart = false, freshnessScore = 50 } = {}) {
  if (isColdStart) {
    const reasons = []
    if (freshnessScore >= 75) reasons.push('Recently posted active opportunity')
    if (String(job.arrangement || '').toLowerCase() === 'remote') {
      reasons.push('Remote-friendly work arrangement')
    }
    if (job.type) reasons.push(`${job.type} opportunity in ${job.location || 'multiple locations'}`)
    return reasons.slice(0, 3)
  }

  const reasons = []
  if (Array.isArray(matchResult?.strengths)) {
    for (const s of matchResult.strengths) {
      if (reasons.length >= 3) break
      reasons.push(s)
    }
  }
  if (reasons.length < 2 && freshnessScore >= 80) {
    reasons.push('Recently posted role with active hiring')
  }
  return reasons.slice(0, 3)
}

function sanitizeJobForFeed(job, savedJobIds) {
  const clean = { ...job }
  delete clean.jobEmbedding
  delete clean.vectorSearchScore
  delete clean.__v
  clean.isSaved = savedJobIds.has(String(job.id))
  return clean
}

/**
 * Stage 2: Deterministic Multi-Factor Re-Ranking.
 */
export function rerankCandidates(studentProfile, jobs = [], context = {}, { isColdStart = false, now = new Date() } = {}) {
  const { savedJobIds = new Set() } = context
  const w = RECOMMENDATION_CONFIG.weights

  const scored = jobs.map((job) => {
    const freshnessScore = calculateFreshnessScore(job, now)

    if (isColdStart) {
      // Cold-start: rank by freshness + public active status; never fabricate a matchScore
      const coldRankScore = freshnessScore
      return {
        job: sanitizeJobForFeed(job, savedJobIds),
        matchScore: null,
        finalScore: coldRankScore,
        matchingMode: 'cold_start',
        reasons: generateRecommendationReasons(studentProfile, job, null, {
          isColdStart: true,
          freshnessScore,
        }),
        matchedSkills: [],
        missingSkills: (job.skills || []).slice(0, 4),
        freshnessScore,
      }
    }

    const matchResult = computeMatch(studentProfile, job)
    const behavioralScore = calculateBehavioralScore(job, context)
    const dismissalPenalty = calculateDismissalPenalty(job, context)

    // Redistribute behavioral weight cleanly when student has no behavioral history yet
    let rawFinal
    if (behavioralScore === null) {
      const totalAvail = w.semanticMatch + w.freshness
      rawFinal =
        matchResult.overallScore * (w.semanticMatch / totalAvail) +
        freshnessScore * (w.freshness / totalAvail) -
        dismissalPenalty
    } else {
      rawFinal =
        matchResult.overallScore * w.semanticMatch +
        freshnessScore * w.freshness +
        behavioralScore * w.behavioral -
        dismissalPenalty
    }

    // Modest nudge down if already saved so fresh unsaved matches surface first
    if (savedJobIds.has(String(job.id))) {
      rawFinal -= 4
    }

    const finalScore = Math.max(0, Math.min(100, Math.round(rawFinal)))

    return {
      job: sanitizeJobForFeed(job, savedJobIds),
      matchScore: matchResult.overallScore,
      finalScore,
      matchingMode: matchResult.matchingMode,
      reasons: generateRecommendationReasons(studentProfile, job, matchResult, {
        isColdStart: false,
        freshnessScore,
      }),
      matchedSkills: (matchResult.matchingSkills || []).slice(0, 5),
      missingSkills: (matchResult.missingSkills || []).slice(0, 4),
      freshnessScore,
    }
  })

  // Deterministic sort: finalScore desc, then freshnessScore desc, then stable job.id asc
  scored.sort(
    (a, b) =>
      b.finalScore - a.finalScore ||
      b.freshnessScore - a.freshnessScore ||
      String(a.job.id).localeCompare(String(b.job.id))
  )

  return scored
}

/**
 * Main entry point: generate personalized paginated recommendations for an authenticated student,
 * persist deduplicated impression records, and return sanitized feed items.
 */
export async function generateRecommendations(
  userId,
  {
    page = 1,
    limit = 10,
    type = 'all',
    arrangement = 'all',
    location = 'all',
    search = '',
    recordImpressions = true,
  } = {}
) {
  await initializeTaxonomyCache()

  const safePage = Math.max(1, Number.parseInt(page, 10) || 1)
  const safeLimit = Math.min(20, Math.max(1, Number.parseInt(limit, 10) || 10))

  const cacheKey = `${userId}:${safePage}:${safeLimit}:${type}:${arrangement}:${location}:${String(search).trim().toLowerCase()}`
  const cached = recommendationCache.get(cacheKey)
  if (cached && Date.now() - cached.cachedAt < RECOMMENDATION_CONFIG.cacheTtlMs) {
    return cached.payload
  }

  const context = await getStudentRecommendationContext(userId)
  const excludeJobIds = Array.from(new Set([...context.appliedJobIds, ...context.dismissedJobIds]))
  const coldStart = isColdStartProfile(context.profile)

  const { retrievalMode, candidates } = await retrieveCandidateJobs(context.profile, {
    excludeJobIds,
    filters: { type, arrangement, location, search },
    limit: RECOMMENDATION_CONFIG.maxCandidates,
  })

  const ranked = rerankCandidates(context.profile, candidates, context, { isColdStart: coldStart })

  const total = ranked.length
  const totalPages = Math.max(1, Math.ceil(total / safeLimit))
  const start = (safePage - 1) * safeLimit
  const pagedSlice = ranked.slice(start, start + safeLimit)
  const impressionId = `imp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`

  const recommendations = pagedSlice.map((item, idx) => ({
    job: item.job,
    matchScore: item.matchScore,
    rankPosition: start + idx + 1,
    impressionId,
    matchingMode: item.matchingMode,
    reasons: item.reasons,
    matchedSkills: item.matchedSkills,
    missingSkills: item.missingSkills,
  }))

  // Persist deduplicated impression events asynchronously (safe bulk upsert)
  if (recordImpressions && isDatabaseConnected() && recommendations.length > 0) {
    const bulkOps = recommendations.map((rec) => ({
      updateOne: {
        filter: {
          userId,
          impressionId,
          jobId: rec.job.id,
          action: 'impression',
        },
        update: {
          $setOnInsert: {
            userId,
            jobId: rec.job.id,
            jobObjectId: rec.job._id || null,
            impressionId,
            rankPosition: rec.rankPosition,
            matchScore: rec.matchScore,
            action: 'impression',
            createdAt: new Date(),
          },
        },
        upsert: true,
      },
    }))
    await RecommendationFeedback.bulkWrite(bulkOps, { ordered: false }).catch(() => {})
  }

  const payload = {
    recommendations,
    recommendationMode: coldStart ? 'cold_start' : 'personalized',
    retrievalMode,
    profileCompletionPrompt: coldStart,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
    },
  }

  recommendationCache.set(cacheKey, { cachedAt: Date.now(), payload })
  return payload
}

/**
 * Record validated student recommendation feedback (click, save, apply, dismiss)
 * tied to server-issued impressions to prevent score tampering or fabricated impressions.
 */
export async function recordRecommendationFeedback({
  userId,
  jobId,
  impressionId,
  rankPosition,
  action,
  reason = null,
}) {
  if (!RECOMMENDATION_ACTIONS.includes(action) || action === 'impression') {
    throw new AppError(
      'Invalid feedback action. Allowed actions: click, save, apply, dismiss.',
      400,
      'VALIDATION_ERROR'
    )
  }

  if (reason && !DISMISS_REASONS.includes(reason)) {
    throw new AppError('Invalid dismiss reason.', 400, 'VALIDATION_ERROR')
  }

  const job = await Job.findOne({ id: jobId }).lean()
  if (!job) {
    throw new AppError(`Job with ID '${jobId}' not found.`, 404, 'JOB_NOT_FOUND')
  }

  // Validate against server-recorded impression so clients cannot forge arbitrary scores or cross-user impressions
  const impressionRecord = await RecommendationFeedback.findOne({
    userId,
    jobId,
    impressionId,
    action: 'impression',
  }).lean()

  if (!impressionRecord) {
    throw new AppError(
      'No matching recommendation impression found for this job and student.',
      400,
      'INVALID_IMPRESSION'
    )
  }

  // Always use the server-recorded matchScore & rankPosition from the impression (prevents client score tampering)
  const trustedScore = impressionRecord.matchScore ?? null
  const trustedRank = impressionRecord.rankPosition || rankPosition

  const doc = await RecommendationFeedback.findOneAndUpdate(
    {
      userId,
      impressionId,
      jobId,
      action,
    },
    {
      $setOnInsert: {
        userId,
        jobId,
        jobObjectId: job._id || null,
        impressionId,
        rankPosition: trustedRank,
        matchScore: trustedScore,
        action,
        dismissReason: action === 'dismiss' ? reason || 'not_interested' : null,
        createdAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  ).lean()

  invalidateStudentRecommendationCache(userId)

  return {
    id: String(doc._id),
    jobId: doc.jobId,
    impressionId: doc.impressionId,
    rankPosition: doc.rankPosition,
    matchScore: doc.matchScore,
    action: doc.action,
    dismissReason: doc.dismissReason,
    createdAt: doc.createdAt,
  }
}
