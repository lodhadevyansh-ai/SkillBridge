import { Assessment, generateAssessmentId } from '../models/Assessment.js'
import { AssessmentSubmission, generateSubmissionId } from '../models/AssessmentSubmission.js'
import { Application } from '../models/Application.js'
import { Job } from '../models/Job.js'
import { APPLICATION_STATUS, TERMINAL_APPLICATION_STATUSES } from '../constants/applicationStatus.js'
import { pipelineService } from './pipelineService.js'
import { pipelineStateMachine } from './pipelineStateMachine.js'
import { notificationStore } from '../db/notificationStore.js'
import { userStore } from '../db/userStore.js'
import { emailService } from './emailService.js'
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js'
import { AppError } from '../utils/AppError.js'

function formatDueDateDisplay(date) {
  return new Date(date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

/**
 * Create a reusable assessment for an owned job.
 */
export async function createAssessment(recruiterId, payload) {
  const job = await Job.findOne({ id: payload.jobId }).lean()
  if (!job) {
    throw new AppError(`Job '${payload.jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }
  if (job.recruiterId !== recruiterId) {
    throw new AppError(
      'Access denied. You can only create assessments for jobs you own.',
      403,
      'FORBIDDEN'
    )
  }

  const created = await Assessment.create({
    id: generateAssessmentId(),
    jobId: job.id,
    recruiterId,
    title: payload.title.trim(),
    type: payload.type,
    instructions: payload.instructions.trim(),
    resourceLinks: Array.isArray(payload.resourceLinks) ? payload.resourceLinks : [],
    maxScore: payload.maxScore,
    passingScore: payload.passingScore,
    defaultDeadlineDays: payload.defaultDeadlineDays,
    autoAdvanceOnPass: Boolean(payload.autoAdvanceOnPass),
  })

  return created.toJSON()
}

/**
 * List assessments and their submissions for a recruiter-owned job.
 */
export async function listJobAssessments(recruiterId, jobId) {
  const job = await Job.findOne({ id: jobId }).lean()
  if (!job) {
    throw new AppError(`Job '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }
  if (job.recruiterId !== recruiterId) {
    throw new AppError('Access denied. You do not own this job posting.', 403, 'FORBIDDEN')
  }

  const [assessments, submissions] = await Promise.all([
    Assessment.find({ jobId, recruiterId }).sort({ createdAt: -1 }).lean(),
    AssessmentSubmission.find({ jobId, recruiterId }).sort({ createdAt: -1 }).lean(),
  ])

  // Enrich submissions with candidate name using one batched query
  const appIds = Array.from(new Set(submissions.map((s) => s.applicationId)))
  const apps =
    appIds.length > 0
      ? await Application.find({ id: { $in: appIds } })
          .select('id studentName studentEmail status currentStageId')
          .lean()
      : []
  const appById = new Map(apps.map((a) => [a.id, a]))
  const asmtById = new Map(assessments.map((a) => [a.id, a]))
  const nowMs = Date.now()

  const enrichedSubmissions = submissions.map((sub) => {
    const app = appById.get(sub.applicationId)
    const asmt = asmtById.get(sub.assessmentId)
    const effectiveStatus =
      sub.status === 'assigned' && sub.dueAt && new Date(sub.dueAt).getTime() < nowMs
        ? 'expired'
        : sub.status
    return {
      ...sub,
      status: effectiveStatus,
      candidateName: app?.studentName || 'Candidate',
      applicationStatus: app?.status || null,
      assessmentTitle: asmt?.title || 'Assessment',
      assessmentType: asmt?.type || 'coding',
      maxScore: asmt?.maxScore ?? 100,
      passingScore: asmt?.passingScore ?? 60,
      autoAdvanceOnPass: Boolean(asmt?.autoAdvanceOnPass),
    }
  })

  return {
    assessments,
    submissions: enrichedSubmissions,
  }
}

/**
 * Assign an assessment to one or more applications belonging to the assessment's job.
 * Advances each candidate to the job pipeline's Assessment stage via pipelineStateMachine.
 */
export async function assignAssessment(recruiterId, assessmentId, { applicationIds = [], deadlineDays } = {}) {
  const assessment = await Assessment.findOne({ id: assessmentId }).lean()
  if (!assessment) {
    throw new AppError(`Assessment '${assessmentId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }
  if (assessment.recruiterId !== recruiterId) {
    throw new AppError(
      'Access denied. You do not own this assessment.',
      403,
      'FORBIDDEN'
    )
  }

  const job = await Job.findOne({ id: assessment.jobId }).lean()
  if (!job || job.recruiterId !== recruiterId) {
    throw new AppError('Access denied. Associated job not found or not owned.', 403, 'FORBIDDEN')
  }

  // Resolve the job's HiringPipeline and verify an Assessment stage exists
  const pipeline = await pipelineService.resolveOrInitializeJobPipeline(recruiterId, job.id)
  const assessmentStage = (pipeline.stages || []).find(
    (s) => s.canonicalCategory === APPLICATION_STATUS.ASSESSMENT && !s.isTerminal
  )
  if (!assessmentStage) {
    throw new AppError(
      "Cannot assign assessment: this job's hiring pipeline does not contain an active 'assessment' stage.",
      400,
      'INVALID_STAGE_TRANSITION'
    )
  }

  const uniqueAppIds = Array.from(new Set(applicationIds.map((id) => String(id).trim()).filter(Boolean)))
  if (uniqueAppIds.length === 0) {
    throw new AppError('At least one valid applicationId is required.', 400, 'VALIDATION_ERROR')
  }

  // Single batched query for all target applications
  const apps = await Application.find({ id: { $in: uniqueAppIds } }).lean()
  const appById = new Map(apps.map((a) => [a.id, a]))

  // Validate existence, job ownership, active status, and duplicate assignment BEFORE writing
  for (const appId of uniqueAppIds) {
    const app = appById.get(appId)
    if (!app) {
      throw new AppError(`Application '${appId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
    }
    if (app.recruiterId !== recruiterId || app.jobId !== assessment.jobId) {
      throw new AppError(
        `Application '${appId}' does not belong to this assessment's job posting.`,
        403,
        'FORBIDDEN'
      )
    }
    if (TERMINAL_APPLICATION_STATUSES.includes(app.status)) {
      throw new AppError(
        `Application '${appId}' is in terminal stage '${app.status}' and cannot be assigned an assessment.`,
        400,
        'INVALID_STAGE_TRANSITION'
      )
    }
  }

  // Check duplicate assignments
  const existingSubs = await AssessmentSubmission.find({
    assessmentId: assessment.id,
    applicationId: { $in: uniqueAppIds },
  })
    .select('applicationId')
    .lean()
  if (existingSubs.length > 0) {
    const dupIds = existingSubs.map((e) => e.applicationId)
    throw new AppError(
      `Assessment is already assigned to application(s): ${dupIds.join(', ')}.`,
      409,
      'DUPLICATE_ASSESSMENT_ASSIGNMENT',
      { duplicateApplicationIds: dupIds }
    )
  }

  // Pre-validate pipeline transition for every application not already in the assessment stage
  for (const appId of uniqueAppIds) {
    const app = appById.get(appId)
    if (app.currentStageId !== assessmentStage.stageId && app.status !== APPLICATION_STATUS.ASSESSMENT) {
      pipelineStateMachine.validateTransition({
        fromStage: app.status,
        fromStageId: app.currentStageId,
        toStage: assessmentStage.stageId,
        pipeline,
        actorRole: 'recruiter',
        reason: `Assessment assigned: ${assessment.title}`,
      })
    }
  }

  const effectiveDays = deadlineDays || assessment.defaultDeadlineDays || 5
  const dueAt = new Date(Date.now() + effectiveDays * 24 * 60 * 60 * 1000)

  const createdSubmissions = []
  for (const appId of uniqueAppIds) {
    const app = appById.get(appId)

    let submission
    try {
      submission = await AssessmentSubmission.create({
        id: generateSubmissionId(),
        assessmentId: assessment.id,
        applicationId: app.id,
        jobId: assessment.jobId,
        studentId: app.studentId,
        recruiterId,
        status: 'assigned',
        dueAt,
      })
    } catch (err) {
      if (err?.code === 11000) {
        throw new AppError(
          `Assessment is already assigned to application '${app.id}'.`,
          409,
          'DUPLICATE_ASSESSMENT_ASSIGNMENT'
        )
      }
      throw err
    }

    // Advance candidate into Assessment stage via pipelineStateMachine if not already there
    if (app.currentStageId !== assessmentStage.stageId && app.status !== APPLICATION_STATUS.ASSESSMENT) {
      try {
        await pipelineStateMachine.transitionStage({
          recruiterId,
          applicationId: app.id,
          toStage: assessmentStage.stageId,
          reason: `Assessment assigned: ${assessment.title}`,
          actorId: recruiterId,
          actorRole: 'recruiter',
        })
      } catch (transErr) {
        // Keep assignment & stage consistent: remove newly created submission if stage transition fails
        await AssessmentSubmission.deleteOne({ id: submission.id })
        throw transErr
      }
    }

    createdSubmissions.push(submission.toJSON())

    // In-app notification + non-blocking email (failures must never corrupt assignment)
    try {
      await notificationStore.createNotification({
        userId: app.studentId,
        type: 'assessment_assigned',
        title: `New Assessment: ${assessment.title}`,
        message: `You have been assigned "${assessment.title}" for ${job.title}. Due by ${formatDueDateDisplay(dueAt)}.`,
        link: '/student/assessments',
        metadata: { assessmentId: assessment.id, submissionId: submission.id, dueAt: dueAt.toISOString() },
      })
    } catch (notifErr) {
      console.warn(`[AssessmentService] Non-blocking notification error: ${notifErr.message}`)
    }

    try {
      const studentUser = await userStore.findById(app.studentId)
      const recipientEmail = app.studentEmail || studentUser?.email || null
      await emailService.sendAssessmentAssignedEmail({
        email: recipientEmail,
        candidateName: app.studentName || studentUser?.fullName || 'Candidate',
        assessmentTitle: assessment.title,
        assessmentType: assessment.type,
        summary: assessment.instructions,
        dueDate: formatDueDateDisplay(dueAt),
        roleTitle: job.title,
        submissionId: submission.id,
      })
    } catch (emailErr) {
      console.warn(`[AssessmentService] Non-blocking email error: ${emailErr.message}`)
    }
  }

  return {
    assignedCount: createdSubmissions.length,
    dueAt: dueAt.toISOString(),
    submissions: createdSubmissions,
  }
}

/**
 * Retrieve assessments assigned to the authenticated student with filters & pagination.
 * Automatically persists overdue `assigned` submissions as `expired`.
 */
export async function getStudentAssessments(studentId, query = {}) {
  const { page, limit, skip } = parsePagination({
    page: query.page,
    limit: query.limit,
    defaultLimit: 20,
  })

  const now = new Date()
  // Mark any overdue assigned submissions for this student as expired
  await AssessmentSubmission.updateMany(
    { studentId, status: 'assigned', dueAt: { $lt: now } },
    { $set: { status: 'expired' } }
  )

  const filter = { studentId }
  const rawStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : ''
  if (rawStatus && rawStatus !== 'all') {
    if (rawStatus === 'pending') {
      filter.status = 'assigned'
    } else if (['assigned', 'submitted', 'graded', 'expired'].includes(rawStatus)) {
      filter.status = rawStatus
    }
  }

  const [submissions, total] = await Promise.all([
    AssessmentSubmission.find(filter)
      .sort({ dueAt: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AssessmentSubmission.countDocuments(filter),
  ])

  const assessmentIds = Array.from(new Set(submissions.map((s) => s.assessmentId)))
  const jobIds = Array.from(new Set(submissions.map((s) => s.jobId)))

  const [assessments, jobs] = await Promise.all([
    assessmentIds.length > 0
      ? Assessment.find({ id: { $in: assessmentIds } })
          .select('id title type instructions resourceLinks maxScore passingScore defaultDeadlineDays')
          .lean()
      : [],
    jobIds.length > 0
      ? Job.find({ id: { $in: jobIds } }).select('id title company').lean()
      : [],
  ])

  const asmtById = new Map(assessments.map((a) => [a.id, a]))
  const jobById = new Map(jobs.map((j) => [j.id, j]))

  const items = submissions.map((sub) => {
    const asmt = asmtById.get(sub.assessmentId) || {}
    const job = jobById.get(sub.jobId) || {}
    return {
      id: sub.id,
      submissionId: sub.id,
      assessmentId: sub.assessmentId,
      applicationId: sub.applicationId,
      jobId: sub.jobId,
      jobTitle: job.title || 'Opportunity',
      company: job.company || '',
      title: asmt.title || 'Skill Assessment',
      type: asmt.type || 'coding',
      instructions: asmt.instructions || '',
      resourceLinks: Array.isArray(asmt.resourceLinks) ? asmt.resourceLinks : [],
      maxScore: asmt.maxScore ?? 100,
      passingScore: asmt.passingScore ?? 60,
      status: sub.status,
      dueAt: sub.dueAt ? new Date(sub.dueAt).toISOString() : null,
      submittedAt: sub.submittedAt ? new Date(sub.submittedAt).toISOString() : null,
      submissionUrl: sub.submissionUrl || null,
      submissionNotes: sub.submissionNotes || '',
      score: sub.status === 'graded' ? sub.score : null,
      passed: sub.status === 'graded' ? sub.passed : null,
      rubricBreakdown: sub.status === 'graded' ? sub.rubricBreakdown || [] : [],
      feedback: sub.status === 'graded' ? sub.feedback || '' : '',
      gradedAt: sub.status === 'graded' && sub.gradedAt ? new Date(sub.gradedAt).toISOString() : null,
    }
  })

  return {
    assessments: items,
    pagination: buildPaginationMeta({ page, limit, total }),
  }
}

/**
 * Submit assessment work by the owning student.
 * Deadline rule (inclusive): on-time if server `now <= dueAt`; rejected & marked `expired` if `now > dueAt`.
 */
export async function submitAssessment(studentId, submissionId, { submissionUrl, submissionNotes = '' }) {
  const submission = await AssessmentSubmission.findOne({ id: submissionId })
  if (!submission) {
    throw new AppError(`Assessment submission '${submissionId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }
  if (submission.studentId !== studentId) {
    throw new AppError(
      'Access denied. You can only submit your own assigned assessments.',
      403,
      'FORBIDDEN'
    )
  }

  if (submission.status === 'graded') {
    throw new AppError('This assessment has already been graded and cannot be modified.', 409, 'ALREADY_GRADED')
  }
  if (submission.status === 'submitted') {
    throw new AppError('This assessment has already been submitted.', 409, 'ALREADY_SUBMITTED')
  }

  const now = new Date()
  if (submission.status === 'expired' || now.getTime() > new Date(submission.dueAt).getTime()) {
    if (submission.status !== 'expired') {
      submission.status = 'expired'
      await submission.save()
    }
    throw new AppError(
      'The deadline for this assessment has passed. Submissions are closed.',
      400,
      'ASSESSMENT_DEADLINE_EXCEEDED'
    )
  }

  // Atomic conditional update prevents concurrent duplicate submissions
  const updated = await AssessmentSubmission.findOneAndUpdate(
    { id: submissionId, studentId, status: 'assigned' },
    {
      $set: {
        status: 'submitted',
        submissionUrl: submissionUrl.trim(),
        submissionNotes: String(submissionNotes || '').trim(),
        submittedAt: now,
      },
    },
    { returnDocument: 'after' }
  ).lean()

  if (!updated) {
    throw new AppError('This assessment has already been submitted or expired.', 409, 'ALREADY_SUBMITTED')
  }

  return updated
}

/**
 * Grade a submitted assessment by the owning recruiter.
 * Server derives `passed = score >= assessment.passingScore` (ignores client `passed`).
 * When `autoAdvanceOnPass === true && passed === true`, advances candidate via pipelineStateMachine;
 * preserves valid grading result with a recruiter-visible warning if automatic transition fails.
 */
export async function gradeSubmission(
  recruiterId,
  submissionId,
  { score, rubricBreakdown = [], feedback = '' }
) {
  const submission = await AssessmentSubmission.findOne({ id: submissionId }).lean()
  if (!submission) {
    throw new AppError(`Assessment submission '${submissionId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }
  if (submission.recruiterId !== recruiterId) {
    throw new AppError(
      'Access denied. You can only grade submissions for your own assessments.',
      403,
      'FORBIDDEN'
    )
  }

  if (submission.status === 'graded') {
    throw new AppError('This submission has already been graded.', 409, 'ALREADY_GRADED')
  }
  if (submission.status !== 'submitted') {
    throw new AppError(
      `Cannot grade submission in status '${submission.status}'. Candidate must submit work first.`,
      400,
      'SUBMISSION_NOT_READY'
    )
  }

  const assessment = await Assessment.findOne({ id: submission.assessmentId }).lean()
  if (!assessment) {
    throw new AppError('Associated assessment was not found.', 404, 'RESOURCE_NOT_FOUND')
  }

  if (score > assessment.maxScore) {
    throw new AppError(
      `Score (${score}) cannot exceed assessment maxScore (${assessment.maxScore}).`,
      400,
      'INVALID_SCORE'
    )
  }

  // Server-authoritative pass/fail derivation
  const passed = score >= assessment.passingScore
  const now = new Date()

  // Atomic conditional update guards against concurrent double-grading
  const gradedDoc = await AssessmentSubmission.findOneAndUpdate(
    { id: submissionId, recruiterId, status: 'submitted' },
    {
      $set: {
        status: 'graded',
        score,
        rubricBreakdown,
        feedback: String(feedback || '').trim(),
        passed,
        gradedBy: recruiterId,
        gradedAt: now,
      },
    },
    { returnDocument: 'after' }
  )

  if (!gradedDoc) {
    throw new AppError('This submission has already been graded.', 409, 'ALREADY_GRADED')
  }

  // Optional Automatic Pipeline Advancement when passed & enabled
  let autoAdvanceResult = {
    attempted: false,
    advanced: false,
    targetStageId: null,
    targetStageName: null,
    warning: null,
  }

  if (assessment.autoAdvanceOnPass && passed) {
    autoAdvanceResult.attempted = true
    try {
      const pipeline = await pipelineService.resolveOrInitializeJobPipeline(recruiterId, submission.jobId)
      const appDoc = await Application.findOne({ id: submission.applicationId }).lean()
      const currentStage =
        (appDoc?.currentStageId &&
          pipeline.stages.find((s) => s.stageId === appDoc.currentStageId)) ||
        pipeline.stages.find((s) => s.canonicalCategory === appDoc?.status)

      const allowedIds = new Set(currentStage?.allowedNextStageIds || [])
      // Prefer configured interview stage if allowed, else next valid non-terminal stage
      const interviewStage = pipeline.stages.find(
        (s) => s.canonicalCategory === APPLICATION_STATUS.INTERVIEW && !s.isTerminal && allowedIds.has(s.stageId)
      )
      const fallbackNextStage = pipeline.stages
        .slice()
        .sort((a, b) => a.order - b.order)
        .find((s) => !s.isTerminal && allowedIds.has(s.stageId) && s.order > (currentStage?.order ?? -1))

      const targetStage = interviewStage || fallbackNextStage
      if (!targetStage) {
        autoAdvanceResult.warning =
          'Candidate passed, but no valid next interview/active stage is configured for automatic advancement.'
      } else {
        const transRes = await pipelineStateMachine.transitionStage({
          recruiterId,
          applicationId: submission.applicationId,
          toStage: targetStage.stageId,
          reason: `Auto-advanced after passing assessment "${assessment.title}" (${score}/${assessment.maxScore})`,
          actorId: recruiterId,
          actorRole: 'recruiter',
        })
        autoAdvanceResult = {
          attempted: true,
          advanced: true,
          targetStageId: transRes.toStageId || targetStage.stageId,
          targetStageName: transRes.stageLabel || targetStage.name,
          warning: null,
        }
      }
    } catch (advErr) {
      // Preserve valid grading result and surface warning clearly
      autoAdvanceResult = {
        attempted: true,
        advanced: false,
        targetStageId: null,
        targetStageName: null,
        warning: `Grading saved, but automatic pipeline advancement failed: ${advErr.message}`,
      }
    }

    gradedDoc.autoAdvanceResult = autoAdvanceResult
    await gradedDoc.save()
  }

  // In-app notification + non-blocking email
  try {
    await notificationStore.createNotification({
      userId: submission.studentId,
      type: 'assessment_graded',
      title: `Assessment Graded: ${assessment.title}`,
      message: `Your submission scored ${score}/${assessment.maxScore} (${passed ? 'Passed' : 'Not Passed'}).`,
      link: '/student/assessments',
      metadata: {
        assessmentId: assessment.id,
        submissionId: submission.id,
        score,
        maxScore: assessment.maxScore,
        passed,
      },
    })
  } catch (notifErr) {
    console.warn(`[AssessmentService] Non-blocking grade notification error: ${notifErr.message}`)
  }

  try {
    const appDoc = await Application.findOne({ id: submission.applicationId })
      .select('studentName studentEmail')
      .lean()
    const studentUser = await userStore.findById(submission.studentId)
    const recipientEmail = appDoc?.studentEmail || studentUser?.email || null
    await emailService.sendAssessmentGradedEmail({
      email: recipientEmail,
      candidateName: appDoc?.studentName || studentUser?.fullName || 'Candidate',
      assessmentTitle: assessment.title,
      score,
      maxScore: assessment.maxScore,
      passed,
      feedback,
      submissionId: submission.id,
    })
  } catch (emailErr) {
    console.warn(`[AssessmentService] Non-blocking grade email error: ${emailErr.message}`)
  }

  return {
    submission: gradedDoc.toJSON(),
    autoAdvanceResult,
  }
}

export const assessmentService = Object.freeze({
  createAssessment,
  listJobAssessments,
  assignAssessment,
  getStudentAssessments,
  submitAssessment,
  gradeSubmission,
})

export default assessmentService
