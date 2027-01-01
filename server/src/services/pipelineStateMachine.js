import { Application } from '../models/Application.js'
import { Job } from '../models/Job.js'
import { HiringPipeline } from '../models/HiringPipeline.js'
import { isDatabaseConnected, assertProductionDatabase } from '../config/database.js'
import {
  APPLICATION_STATUS,
  CANONICAL_APPLICATION_STATUSES,
  TERMINAL_APPLICATION_STATUSES,
  getApplicationStatusLabel,
  normalizeApplicationStatus,
} from '../constants/applicationStatus.js'
import { runInTransaction } from '../utils/withTransaction.js'
import { AppError } from '../utils/AppError.js'
import { notificationStore } from '../db/notificationStore.js'
import { recruiterStore } from '../db/recruiterStore.js'
import { userStore } from '../db/userStore.js'
import { emailService } from './emailService.js'

export const MAX_BULK_BATCH_SIZE = 50

/**
 * Explicit recruitment pipeline transition matrix (Phase 3.1).
 * Terminal stages (`hired`, `rejected`, `withdrawn`) have no ordinary outgoing transitions.
 */
export const ALLOWED_TRANSITIONS = Object.freeze({
  [APPLICATION_STATUS.APPLIED]: Object.freeze([
    APPLICATION_STATUS.SCREENING,
    APPLICATION_STATUS.SHORTLISTED,
    APPLICATION_STATUS.REJECTED,
  ]),
  [APPLICATION_STATUS.SCREENING]: Object.freeze([
    APPLICATION_STATUS.SHORTLISTED,
    APPLICATION_STATUS.ASSESSMENT,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.APPLIED,
  ]),
  [APPLICATION_STATUS.SHORTLISTED]: Object.freeze([
    APPLICATION_STATUS.ASSESSMENT,
    APPLICATION_STATUS.INTERVIEW,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.SCREENING,
  ]),
  [APPLICATION_STATUS.ASSESSMENT]: Object.freeze([
    APPLICATION_STATUS.INTERVIEW,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.SHORTLISTED,
  ]),
  [APPLICATION_STATUS.INTERVIEW]: Object.freeze([
    APPLICATION_STATUS.OFFER,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.ASSESSMENT,
    APPLICATION_STATUS.SHORTLISTED,
  ]),
  [APPLICATION_STATUS.OFFER]: Object.freeze([
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.INTERVIEW,
  ]),
  [APPLICATION_STATUS.HIRED]: Object.freeze([]),
  [APPLICATION_STATUS.REJECTED]: Object.freeze([]),
  [APPLICATION_STATUS.WITHDRAWN]: Object.freeze([]),
})

const DEFAULT_STAGE_NOTES = Object.freeze({
  [APPLICATION_STATUS.APPLIED]: 'Application received.',
  [APPLICATION_STATUS.SCREENING]: 'Application moved to resume screening.',
  [APPLICATION_STATUS.SHORTLISTED]: 'Candidate shortlisted based on role qualifications.',
  [APPLICATION_STATUS.ASSESSMENT]: 'Candidate moved to technical assessment stage.',
  [APPLICATION_STATUS.INTERVIEW]: 'Candidate advanced to interview stage.',
  [APPLICATION_STATUS.OFFER]: 'Offer extended to candidate.',
  [APPLICATION_STATUS.HIRED]: 'Candidate hired for the role.',
  [APPLICATION_STATUS.REJECTED]: 'Application declined after evaluation.',
  [APPLICATION_STATUS.WITHDRAWN]: 'Application withdrawn by candidate.',
})

/**
 * Sanitize user-supplied reason/note text to prevent control-char/HTML injection.
 */
export function sanitizeReason(rawReason) {
  if (rawReason === null || rawReason === undefined) return ''
  return String(rawReason)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1000)
}

/**
 * Validate optional Offer stage metadata.
 * Never fabricates salary or dates; persists only validated supplied fields.
 */
export function validateOfferDetails(offerDetails) {
  if (offerDetails === null || offerDetails === undefined) return null
  if (typeof offerDetails !== 'object' || Array.isArray(offerDetails)) {
    throw new AppError(
      'offerDetails must be a valid object.',
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  const cleaned = {}

  if (offerDetails.salary !== undefined && offerDetails.salary !== null && offerDetails.salary !== '') {
    const num = Number(offerDetails.salary)
    if (!Number.isFinite(num) || num <= 0) {
      throw new AppError(
        'Offer salary must be a positive number.',
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }
    cleaned.salary = num
  }

  for (const dateField of ['joiningDate', 'expiresAt', 'acceptedAt']) {
    if (offerDetails[dateField] !== undefined && offerDetails[dateField] !== null && offerDetails[dateField] !== '') {
      const parsed = new Date(offerDetails[dateField])
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError(
          `Offer ${dateField} must be a valid ISO date.`,
          400,
          'INVALID_STAGE_TRANSITION'
        )
      }
      cleaned[dateField] = parsed
    }
  }

  return Object.keys(cleaned).length > 0 ? cleaned : null
}

/**
 * Validate a requested stage transition against either:
 * 1. The job's assigned HiringPipeline (Phase 3.2 dynamic transition rules), OR
 * 2. The canonical Phase 3.1 transition matrix (when no custom pipeline is supplied / legacy job).
 *
 * Throws AppError(400, 'INVALID_STAGE_TRANSITION') or AppError(403, 'FORBIDDEN') on violation.
 */
export function validateTransition({
  fromStage,
  fromStageId = null,
  toStage,
  pipeline = null,
  actorRole = 'recruiter',
  reason = '',
  overrideTerminal = false,
  offerDetails = null,
} = {}) {
  const sanitizedReason = sanitizeReason(reason)

  // --- Phase 3.2 Dynamic HiringPipeline Path ---
  if (pipeline && Array.isArray(pipeline.stages) && pipeline.stages.length > 0 && actorRole !== 'student') {
    const canonicalFromStatus = normalizeApplicationStatus(fromStage)
    if (canonicalFromStatus === APPLICATION_STATUS.WITHDRAWN) {
      throw new AppError(
        'Candidate-initiated withdrawn applications cannot be modified or reopened by a recruiter.',
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }

    const rawTo = typeof toStage === 'string' ? toStage.trim() : ''
    if (!rawTo) {
      throw new AppError('Target stage is required.', 400, 'INVALID_STAGE_TRANSITION')
    }
    if (rawTo === APPLICATION_STATUS.WITHDRAWN) {
      throw new AppError(
        "Stage 'withdrawn' is candidate-initiated and cannot be assigned by a recruiter.",
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }

    if (actorRole !== 'recruiter' && actorRole !== 'admin') {
      throw new AppError('Unauthorized actor role for recruitment stage transition.', 403, 'FORBIDDEN')
    }

    const stagesById = new Map(pipeline.stages.map((s) => [s.stageId, s]))

    // Resolve current stage by currentStageId first, falling back to canonicalCategory for legacy apps
    let currentStageObj =
      (fromStageId && stagesById.get(fromStageId)) ||
      (fromStage && stagesById.get(fromStage)) ||
      (canonicalFromStatus
        ? pipeline.stages.find((s) => s.canonicalCategory === canonicalFromStatus)
        : null)

    if (!currentStageObj) {
      throw new AppError(
        `Current application stage '${fromStageId || fromStage}' does not exist in the assigned hiring pipeline.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }

    // Resolve target stage strictly within THIS assigned pipeline (stageId first, then unique canonicalCategory fallback)
    let targetStageObj = stagesById.get(rawTo) || null
    if (!targetStageObj && CANONICAL_APPLICATION_STATUSES.includes(rawTo)) {
      const catMatches = pipeline.stages.filter((s) => s.canonicalCategory === rawTo)
      if (catMatches.length === 1) {
        targetStageObj = catMatches[0]
      }
    }

    if (!targetStageObj) {
      throw new AppError(
        `Target stage '${rawTo}' does not exist in this job's assigned hiring pipeline.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }

    if (currentStageObj.stageId === targetStageObj.stageId) {
      throw new AppError(
        `Application is already in stage '${targetStageObj.name}'.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }

    let appliedOverride = false
    const isFromTerminal =
      Boolean(currentStageObj.isTerminal) ||
      TERMINAL_APPLICATION_STATUSES.includes(currentStageObj.canonicalCategory)

    if (isFromTerminal) {
      if (overrideTerminal !== true) {
        throw new AppError(
          `Cannot transition out of terminal stage '${currentStageObj.name}' without explicit overrideTerminal=true and a reason.`,
          400,
          'INVALID_STAGE_TRANSITION'
        )
      }
      if (sanitizedReason.length < 5) {
        throw new AppError(
          'Reopening a terminal-stage application requires a meaningful reason (at least 5 characters).',
          400,
          'INVALID_STAGE_TRANSITION'
        )
      }
      if (targetStageObj.isTerminal || TERMINAL_APPLICATION_STATUSES.includes(targetStageObj.canonicalCategory)) {
        throw new AppError(
          `Terminal override target '${targetStageObj.name}' must be an active non-terminal stage.`,
          400,
          'INVALID_STAGE_TRANSITION'
        )
      }
      appliedOverride = true
    } else {
      const allowedNextIds = Array.isArray(currentStageObj.allowedNextStageIds)
        ? currentStageObj.allowedNextStageIds
        : []
      if (!allowedNextIds.includes(targetStageObj.stageId)) {
        throw new AppError(
          `Transition from '${currentStageObj.name}' to '${targetStageObj.name}' is not allowed by this job's hiring pipeline.`,
          400,
          'INVALID_STAGE_TRANSITION'
        )
      }
    }

    if (
      targetStageObj.canonicalCategory === APPLICATION_STATUS.REJECTED &&
      sanitizedReason.length < 3
    ) {
      throw new AppError(
        'A rejection reason (at least 3 characters) is required when moving a candidate to Rejected.',
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }

    let validatedOfferDetails = null
    if (
      targetStageObj.canonicalCategory === APPLICATION_STATUS.OFFER &&
      offerDetails !== null &&
      offerDetails !== undefined
    ) {
      validatedOfferDetails = validateOfferDetails(offerDetails)
    }

    return {
      valid: true,
      fromStage: currentStageObj.canonicalCategory,
      toStage: targetStageObj.canonicalCategory,
      fromStageId: currentStageObj.stageId,
      toStageId: targetStageObj.stageId,
      stageLabel: targetStageObj.name,
      autoNotifyCandidate: targetStageObj.autoNotifyCandidate !== false,
      sanitizedReason,
      overrideTerminal: appliedOverride,
      validatedOfferDetails,
    }
  }

  // --- Phase 3.1 Canonical Fallback Path (Student Withdrawals & Legacy Jobs without pipelineId) ---
  const canonicalFrom = normalizeApplicationStatus(fromStage)
  if (!canonicalFrom || !CANONICAL_APPLICATION_STATUSES.includes(canonicalFrom)) {
    throw new AppError(
      `Current application stage '${fromStage}' is invalid.`,
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  // Strictly validate requested target stage key (reject unknown/malformed values)
  const rawTo = typeof toStage === 'string' ? toStage.trim() : ''
  const canonicalTo = CANONICAL_APPLICATION_STATUSES.includes(rawTo) ? rawTo : null
  if (!canonicalTo) {
    throw new AppError(
      `Invalid target stage '${toStage}'. Allowed canonical stages: ${CANONICAL_APPLICATION_STATUSES.join(', ')}.`,
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  // Reject no-op same-stage transitions
  if (canonicalFrom === canonicalTo) {
    throw new AppError(
      `Application is already in stage '${canonicalTo}'.`,
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  const isFromTerminal = TERMINAL_APPLICATION_STATUSES.includes(canonicalFrom)

  // Candidate withdrawal rules
  if (actorRole === 'student') {
    if (canonicalTo !== APPLICATION_STATUS.WITHDRAWN) {
      throw new AppError(
        'Students may only withdraw their own application and cannot set recruiter-managed stages.',
        403,
        'FORBIDDEN'
      )
    }
    if (isFromTerminal) {
      throw new AppError(
        `Cannot withdraw an application that is already '${canonicalFrom}'.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }
    return {
      valid: true,
      fromStage: canonicalFrom,
      toStage: canonicalTo,
      sanitizedReason: sanitizedReason || DEFAULT_STAGE_NOTES[APPLICATION_STATUS.WITHDRAWN],
      overrideTerminal: false,
      validatedOfferDetails: null,
    }
  }

  // Recruiter / Admin rules
  if (actorRole !== 'recruiter' && actorRole !== 'admin') {
    throw new AppError(
      'Unauthorized actor role for recruitment stage transition.',
      403,
      'FORBIDDEN'
    )
  }

  // Candidate-initiated `withdrawn` cannot be set or overwritten by recruiters
  if (canonicalTo === APPLICATION_STATUS.WITHDRAWN) {
    throw new AppError(
      "Stage 'withdrawn' is candidate-initiated and cannot be assigned by a recruiter.",
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  if (canonicalFrom === APPLICATION_STATUS.WITHDRAWN) {
    throw new AppError(
      'Candidate-initiated withdrawn applications cannot be modified or reopened by a recruiter.',
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  // Terminal-stage immutability & explicit override policy
  let appliedOverride = false
  if (isFromTerminal) {
    if (overrideTerminal !== true) {
      throw new AppError(
        `Cannot transition out of terminal stage '${canonicalFrom}' without explicit overrideTerminal=true and a reason.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }
    if (sanitizedReason.length < 5) {
      throw new AppError(
        'Reopening a terminal-stage application requires a meaningful reason (at least 5 characters).',
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }
    if (TERMINAL_APPLICATION_STATUSES.includes(canonicalTo)) {
      throw new AppError(
        `Terminal override target '${canonicalTo}' must be an active non-terminal stage.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }
    appliedOverride = true
  } else {
    const allowedTargets = ALLOWED_TRANSITIONS[canonicalFrom] || []
    if (!allowedTargets.includes(canonicalTo)) {
      throw new AppError(
        `Transition from '${canonicalFrom}' to '${canonicalTo}' is not allowed. Allowed next stages: ${allowedTargets.join(', ') || 'none'}.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }
  }

  // Rejection requires a non-empty reason
  if (canonicalTo === APPLICATION_STATUS.REJECTED && sanitizedReason.length < 3) {
    throw new AppError(
      'A rejection reason (at least 3 characters) is required when moving a candidate to Rejected.',
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  // Offer metadata validation (only when provided)
  let validatedOfferDetails = null
  if (canonicalTo === APPLICATION_STATUS.OFFER && offerDetails !== null && offerDetails !== undefined) {
    validatedOfferDetails = validateOfferDetails(offerDetails)
  }

  return {
    valid: true,
    fromStage: canonicalFrom,
    toStage: canonicalTo,
    sanitizedReason,
    overrideTerminal: appliedOverride,
    validatedOfferDetails,
  }
}

/**
 * Single authoritative Job stage counter updater.
 * Ensures stageCounts[stage], shortlistedCount, and applicantsCount never go negative.
 */
export function applyJobStageCounterDelta(jobDoc, fromStage, toStage) {
  if (!jobDoc || !fromStage || !toStage || fromStage === toStage) return

  if (!jobDoc.stageCounts || typeof jobDoc.stageCounts !== 'object') {
    jobDoc.stageCounts = {}
  }

  const prevCount = Number(jobDoc.stageCounts[fromStage] || 0)
  const nextCount = Number(jobDoc.stageCounts[toStage] || 0)

  jobDoc.stageCounts[fromStage] = Math.max(0, prevCount - 1)
  jobDoc.stageCounts[toStage] = Math.max(0, nextCount + 1)

  // Keep legacy shortlistedCount synchronized with canonical stageCounts.shortlisted
  if (fromStage === APPLICATION_STATUS.SHORTLISTED) {
    jobDoc.shortlistedCount = Math.max(0, Number(jobDoc.shortlistedCount || 0) - 1)
  } else if (toStage === APPLICATION_STATUS.SHORTLISTED) {
    jobDoc.shortlistedCount = Math.max(0, Number(jobDoc.shortlistedCount || 0) + 1)
  }

  // Candidate withdrawal decrements active applicantsCount
  if (toStage === APPLICATION_STATUS.WITHDRAWN) {
    jobDoc.applicantsCount = Math.max(0, Number(jobDoc.applicantsCount || 0) - 1)
  }
}

function formatDateGB(date) {
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function mapApplicationToRecruiterView(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc
  const stage = normalizeApplicationStatus(obj.status) || APPLICATION_STATUS.APPLIED
  const stageLabel = getApplicationStatusLabel(stage)
  const candidateName = obj.studentName || 'Candidate'
  const initials = candidateName
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  return {
    id: obj.id,
    candidateId: obj.studentId,
    studentId: obj.studentId,
    recruiterId: obj.recruiterId,
    candidateName,
    initials: initials || 'C',
    email: obj.studentEmail || '',
    phone: obj.studentPhone || '',
    roleApplied: obj.jobTitle || '',
    company: obj.company || '',
    jobId: obj.jobId,
    appliedDate: obj.appliedAt ? formatDateGB(new Date(obj.appliedAt)) : formatDateGB(new Date()),
    appliedAt: obj.appliedAt || null,
    matchScore: obj.matchScore ?? 85,
    stage,
    status: stage,
    currentStageId: obj.currentStageId || stage,
    stageLabel,
    rejectionReason: obj.rejectionReason || null,
    hiredAt: obj.hiredAt || null,
    offerDetails: obj.offerDetails || null,
    resumeUrl: obj.resumeUrl || '',
    resumeName: obj.resumeName || '',
    interview: obj.interview || null,
    notes: Array.isArray(obj.notes) ? obj.notes : [],
    stageHistory: Array.isArray(obj.stageHistory) ? obj.stageHistory : [],
    statusHistory: Array.isArray(obj.timeline)
      ? obj.timeline.map((t) => ({
          stageLabel: t.status,
          changedAt: t.date,
          note: t.note,
        }))
      : [],
  }
}

function applyMutationToApplicationDoc(doc, validation, { actorId, actorRole, now }) {
  const {
    fromStage,
    toStage,
    toStageId,
    stageLabel: resolvedLabel,
    sanitizedReason,
    overrideTerminal,
    validatedOfferDetails,
  } = validation
  const stageLabel = resolvedLabel || getApplicationStatusLabel(toStage)
  const entryNote = sanitizedReason || DEFAULT_STAGE_NOTES[toStage] || `Status updated to ${stageLabel}`

  doc.status = toStage
  doc.currentStageId = toStageId || toStage

  if (toStage === APPLICATION_STATUS.REJECTED) {
    doc.rejectionReason = sanitizedReason
  } else if (overrideTerminal && fromStage === APPLICATION_STATUS.REJECTED) {
    doc.rejectionReason = null
  }

  if (toStage === APPLICATION_STATUS.HIRED) {
    doc.hiredAt = now
  } else if (overrideTerminal && fromStage === APPLICATION_STATUS.HIRED) {
    doc.hiredAt = null
  }

  if (toStage === APPLICATION_STATUS.OFFER && validatedOfferDetails) {
    doc.offerDetails = {
      ...(doc.offerDetails && typeof doc.offerDetails.toObject === 'function'
        ? doc.offerDetails.toObject()
        : doc.offerDetails || {}),
      ...validatedOfferDetails,
    }
  }

  if (!Array.isArray(doc.stageHistory)) {
    doc.stageHistory = []
  }
  doc.stageHistory.push({
    fromStage,
    toStage,
    changedBy: actorId ? String(actorId) : null,
    actorRole: actorRole || 'recruiter',
    reason: sanitizedReason,
    overrideTerminal,
    timestamp: now,
  })

  if (!Array.isArray(doc.timeline)) {
    doc.timeline = []
  }
  doc.timeline.push({
    status: stageLabel,
    date: formatDateGB(now),
    note: entryNote,
  })

  return { stageLabel, entryNote }
}

async function dispatchStatusEmailNonBlocking(candidateView, newStage, stageLabel, entryNote) {
  try {
    const candidateStudentId = candidateView.studentId || candidateView.candidateId
    const studentUser = candidateStudentId ? await userStore.findById(candidateStudentId) : null
    const candidateEmail = candidateView.email || studentUser?.email || null

    await emailService.sendStatusChangeEmail({
      candidateName: candidateView.candidateName || 'Candidate',
      email: candidateEmail,
      role: candidateView.roleApplied || 'your application',
      company: candidateView.company || 'SkillBridge Hiring Partner',
      newStage,
      stageLabel,
      note: entryNote,
      applicationId: candidateView.id,
    })
  } catch (err) {
    console.warn(`[PipelineStateMachine] Non-blocking status email failed: ${err.message}`)
  }
}

/**
 * Atomically transition a single candidate application to a new recruitment stage
 * inside a MongoDB transaction (updating Application, stageHistory, Job counters, and Notification).
 */
export async function transitionStage({
  recruiterId,
  applicationId,
  toStage,
  reason = '',
  note = '',
  overrideTerminal = false,
  offerDetails = null,
  actorId = null,
  actorRole = 'recruiter',
} = {}) {
  assertProductionDatabase()
  const effectiveReason = reason || note || ''
  const now = new Date()

  // Non-production isolated in-memory test compatibility (never active in production)
  if (!isDatabaseConnected()) {
    const canonicalTo = normalizeApplicationStatus(toStage)
    if (!canonicalTo) {
      throw new AppError(`Invalid candidate stage '${toStage}'.`, 400, 'INVALID_STAGE_TRANSITION')
    }
    const updated = await recruiterStore.updateCandidateStage(
      recruiterId,
      applicationId,
      canonicalTo,
      effectiveReason
    )
    return {
      candidate: updated,
      fromStage: null,
      toStage: canonicalTo,
      stageLabel: updated.stageLabel || getApplicationStatusLabel(canonicalTo),
      entryNote: effectiveReason,
      overrideTerminal: Boolean(overrideTerminal),
    }
  }

  const txResult = await runInTransaction(
    async (session) => {
      const doc = await Application.findOne({ id: applicationId }).session(session)
      if (!doc) {
        throw new AppError(
          `Candidate application '${applicationId}' was not found.`,
          404,
          'RESOURCE_NOT_FOUND'
        )
      }

      if (actorRole === 'recruiter' && doc.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not have permission to view or manage another recruiter’s candidate application.',
          403,
          'FORBIDDEN'
        )
      }

      const jobDoc = await Job.findOne({ id: doc.jobId }).session(session)
      if (actorRole === 'recruiter' && jobDoc && jobDoc.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not own the job associated with this application.',
          403,
          'FORBIDDEN'
        )
      }

      // Phase 3.2: Resolve assigned HiringPipeline dynamically when configured on the job
      const assignedPipeline =
        jobDoc?.pipelineId
          ? await HiringPipeline.findOne({ id: jobDoc.pipelineId }).session(session).lean()
          : null

      const validation = validateTransition({
        fromStage: doc.status,
        fromStageId: doc.currentStageId,
        toStage,
        pipeline: assignedPipeline,
        actorRole,
        reason: effectiveReason,
        overrideTerminal: Boolean(overrideTerminal),
        offerDetails,
      })

      const { stageLabel, entryNote } = applyMutationToApplicationDoc(doc, validation, {
        actorId: actorId || recruiterId,
        actorRole,
        now,
      })

      await doc.save({ session })

      if (jobDoc) {
        applyJobStageCounterDelta(jobDoc, validation.fromStage, validation.toStage)
        await jobDoc.save({ session })
      }

      const mapped = mapApplicationToRecruiterView(doc)
      mapped.stageLabel = stageLabel
      const isShortlist = validation.toStage === APPLICATION_STATUS.SHORTLISTED
      const shouldNotify = validation.autoNotifyCandidate !== false

      if (doc.studentId && shouldNotify) {
        await notificationStore.createNotification({
          userId: doc.studentId,
          type: isShortlist ? 'candidate_shortlisted' : 'status_change',
          title: isShortlist ? "You've Been Shortlisted! 🎉" : 'Application Status Updated',
          message: isShortlist
            ? `Congratulations! ${mapped.company || 'The recruiter'} shortlisted your profile for ${mapped.roleApplied || 'your application'}.`
            : `Your application for ${mapped.roleApplied || 'your application'} has moved to "${stageLabel}".`,
          link: '/student/applications',
          metadata: { applicationId: doc.id, stage: validation.toStage, stageId: validation.toStageId || validation.toStage },
          session,
        })
      }

      return {
        candidate: mapped,
        fromStage: validation.fromStage,
        toStage: validation.toStage,
        toStageId: validation.toStageId || validation.toStage,
        stageLabel,
        entryNote,
        autoNotifyCandidate: shouldNotify,
        overrideTerminal: validation.overrideTerminal,
      }
    },
    { operationName: 'pipelineStateMachine.transitionStage' }
  )

  // Non-blocking email notification after transaction commits (respects stage autoNotifyCandidate)
  if (txResult.autoNotifyCandidate !== false) {
    dispatchStatusEmailNonBlocking(
      txResult.candidate,
      txResult.toStage,
      txResult.stageLabel,
      txResult.entryNote
    )
  }

  return txResult
}

/**
 * Atomically transition multiple selected applications to a target stage in one transaction.
 * Zero partial updates: if ANY application fails existence, ownership, or transition validation,
 * the entire batch is rejected before any document is modified.
 */
export async function bulkTransitionStages({
  recruiterId,
  applicationIds = [],
  toStage,
  reason = '',
  note = '',
  overrideTerminal = false,
  offerDetails = null,
  actorId = null,
  actorRole = 'recruiter',
} = {}) {
  if (!Array.isArray(applicationIds) || applicationIds.length === 0) {
    throw new AppError(
      'applicationIds must be a non-empty array.',
      400,
      'VALIDATION_ERROR'
    )
  }

  const uniqueIds = Array.from(
    new Set(applicationIds.map((id) => String(id || '').trim()).filter(Boolean))
  )

  if (uniqueIds.length === 0) {
    throw new AppError(
      'applicationIds must contain at least one valid application ID.',
      400,
      'VALIDATION_ERROR'
    )
  }

  if (uniqueIds.length > MAX_BULK_BATCH_SIZE) {
    throw new AppError(
      `Bulk stage updates are limited to at most ${MAX_BULK_BATCH_SIZE} applications per request.`,
      400,
      'VALIDATION_ERROR'
    )
  }

  const effectiveReason = reason || note || ''
  const now = new Date()

  const txResult = await runInTransaction(
    async (session) => {
      // Single batched query — avoids N+1 lookups
      const docs = await Application.find({ id: { $in: uniqueIds } }).session(session)
      const docById = new Map(docs.map((d) => [d.id, d]))

      // 1. Verify existence & strict recruiter ownership for EVERY application before mutating anything
      const missingIds = uniqueIds.filter((id) => !docById.has(id))
      if (missingIds.length > 0) {
        throw new AppError(
          `One or more requested applications were not found (${missingIds.length} missing).`,
          404,
          'RESOURCE_NOT_FOUND',
          { missingIds }
        )
      }

      if (actorRole === 'recruiter') {
        const unauthorized = docs.some((d) => d.recruiterId !== recruiterId)
        if (unauthorized) {
          throw new AppError(
            'Access denied. One or more selected applications do not belong to your job postings.',
            403,
            'FORBIDDEN'
          )
        }
      }

      // 2. Single batched query for all referenced jobs + verify job ownership
      const jobIds = Array.from(new Set(docs.map((d) => d.jobId).filter(Boolean)))
      const jobDocs = await Job.find({ id: { $in: jobIds } }).session(session)
      const jobById = new Map(jobDocs.map((j) => [j.id, j]))

      if (actorRole === 'recruiter') {
        const unauthorizedJob = jobDocs.some((j) => j.recruiterId !== recruiterId)
        if (unauthorizedJob) {
          throw new AppError(
            'Access denied. One or more selected applications belong to a job you do not own.',
            403,
            'FORBIDDEN'
          )
        }
      }

      // 2.5 Single batched query for any assigned HiringPipelines across referenced jobs
      const pipelineIds = Array.from(new Set(jobDocs.map((j) => j.pipelineId).filter(Boolean)))
      const pipelineDocs =
        pipelineIds.length > 0
          ? await HiringPipeline.find({ id: { $in: pipelineIds } }).session(session).lean()
          : []
      const pipelineById = new Map(pipelineDocs.map((p) => [p.id, p]))

      // 3. Validate EVERY transition before applying any writes
      const validations = new Map()
      const failures = []

      for (const id of uniqueIds) {
        const doc = docById.get(id)
        const jobDoc = jobById.get(doc.jobId)
        const assignedPipeline = jobDoc?.pipelineId ? pipelineById.get(jobDoc.pipelineId) || null : null
        try {
          const validation = validateTransition({
            fromStage: doc.status,
            fromStageId: doc.currentStageId,
            toStage,
            pipeline: assignedPipeline,
            actorRole,
            reason: effectiveReason,
            overrideTerminal: Boolean(overrideTerminal),
            offerDetails,
          })
          validations.set(id, validation)
        } catch (err) {
          failures.push({
            applicationId: id,
            currentStage: doc.currentStageId || normalizeApplicationStatus(doc.status) || doc.status,
            message: err.message,
            code: err.code || 'INVALID_STAGE_TRANSITION',
          })
        }
      }

      if (failures.length > 0) {
        throw new AppError(
          `Bulk stage update aborted: ${failures.length} of ${uniqueIds.length} application(s) failed transition validation.`,
          400,
          'INVALID_STAGE_TRANSITION',
          { failures }
        )
      }

      // 4. Apply all mutations atomically within the same session
      const updatedCandidates = []
      const touchedJobs = new Set()

      for (const id of uniqueIds) {
        const doc = docById.get(id)
        const validation = validations.get(id)
        const { stageLabel, entryNote } = applyMutationToApplicationDoc(doc, validation, {
          actorId: actorId || recruiterId,
          actorRole,
          now,
        })
        await doc.save({ session })

        const jobDoc = jobById.get(doc.jobId)
        if (jobDoc) {
          applyJobStageCounterDelta(jobDoc, validation.fromStage, validation.toStage)
          touchedJobs.add(jobDoc.id)
        }

        const mapped = mapApplicationToRecruiterView(doc)
        updatedCandidates.push({
          candidate: mapped,
          toStage: validation.toStage,
          stageLabel,
          entryNote,
        })

        if (doc.studentId) {
          const isShortlist = validation.toStage === APPLICATION_STATUS.SHORTLISTED
          await notificationStore.createNotification({
            userId: doc.studentId,
            type: isShortlist ? 'candidate_shortlisted' : 'status_change',
            title: isShortlist ? "You've Been Shortlisted! 🎉" : 'Application Status Updated',
            message: isShortlist
              ? `Congratulations! ${mapped.company || 'The recruiter'} shortlisted your profile for ${mapped.roleApplied || 'your application'}.`
              : `Your application for ${mapped.roleApplied || 'your application'} has moved to "${stageLabel}".`,
            link: '/student/applications',
            metadata: { applicationId: doc.id, stage: validation.toStage, bulk: true },
            session,
          })
        }
      }

      for (const jId of touchedJobs) {
        const jobDoc = jobById.get(jId)
        if (jobDoc) {
          await jobDoc.save({ session })
        }
      }

      return {
        updatedCount: updatedCandidates.length,
        stage: toStage,
        stageLabel: getApplicationStatusLabel(toStage),
        updatedApplicationIds: uniqueIds,
        candidates: updatedCandidates,
      }
    },
    { operationName: 'pipelineStateMachine.bulkTransitionStages' }
  )

  // Non-blocking emails after commit
  for (const item of txResult.candidates) {
    dispatchStatusEmailNonBlocking(item.candidate, item.toStage, item.stageLabel, item.entryNote)
  }

  return {
    updatedCount: txResult.updatedCount,
    stage: txResult.stage,
    stageLabel: txResult.stageLabel,
    updatedApplicationIds: txResult.updatedApplicationIds,
    applications: txResult.candidates.map((c) => c.candidate),
  }
}

export const pipelineStateMachine = Object.freeze({
  ALLOWED_TRANSITIONS,
  MAX_BULK_BATCH_SIZE,
  sanitizeReason,
  validateOfferDetails,
  validateTransition,
  applyJobStageCounterDelta,
  transitionStage,
  bulkTransitionStages,
})

export default pipelineStateMachine
