import { recruiterStore } from '../db/recruiterStore.js'
import { pipelineStateMachine } from '../services/pipelineStateMachine.js'
import { interviewService } from '../services/interviewService.js'
import { pipelineService } from '../services/pipelineService.js'
import { Application, StudentProfile } from '../models/index.js'
import { APPLICATION_STATUS, normalizeApplicationStatus } from '../constants/applicationStatus.js'
import { isDatabaseConnected } from '../config/database.js'
import { auditLogger } from '../services/auditLogger.js'
import { scheduleJobEmbeddingRefresh } from '../services/embeddingService.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const getRecruiterDashboard = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const dashboardData = await recruiterStore.getDashboard(req.user.id)
  return res.status(200).json({
    success: true,
    data: dashboardData,
  })
})

export const getRecruiterDashboardStats = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const dashboardData = await recruiterStore.getDashboard(req.user.id)
  const pipeline = dashboardData.candidatePipeline || {
    applied: 0,
    inReview: 0,
    shortlisted: 0,
    interview: 0,
    offer: 0,
  }

  return res.status(200).json({
    success: true,
    data: {
      openRoles: dashboardData.stats?.openRoles?.value ?? 0,
      totalApplicants: dashboardData.stats?.totalApplicants?.value ?? 0,
      shortlisted: dashboardData.stats?.shortlisted?.value ?? 0,
      interviewsThisWeek: dashboardData.stats?.interviewsThisWeek?.value ?? 0,
      pipeline: {
        applied: pipeline.applied ?? 0,
        inReview: pipeline.inReview ?? 0,
        shortlisted: pipeline.shortlisted ?? 0,
        interview: pipeline.interview ?? 0,
        offer: pipeline.offer ?? 0,
      },
    },
  })
})

export const getRecruiterProfile = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const profile = await recruiterStore.getCompanyProfile(req.user.id)
  return res.status(200).json({
    success: true,
    data: profile,
  })
})

export const updateRecruiterProfile = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const updated = await recruiterStore.updateCompanyProfile(recruiterId, req.body)

  try {
    auditLogger.log({
      actorId: recruiterId,
      actorRole: req.user.role,
      action: 'UPDATE_COMPANY_PROFILE',
      targetType: 'company',
      targetId: recruiterId,
      metadata: { companyName: updated.companyName },
    })
  } catch {
    // ignore
  }

  return res.status(200).json({
    success: true,
    message: 'Company profile updated successfully.',
    data: updated,
  })
})

export const getRecruiterJobs = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { search = '', status = 'all', page = 1, limit = 10 } = req.query
  const result = await recruiterStore.getRecruiterJobs(req.user.id, { search, status, page, limit })
  return res.status(200).json({
    success: true,
    data: result,
  })
})

export const getRecruiterJobById = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const result = await recruiterStore.getRecruiterJobById(req.user.id, req.params.id)
  return res.status(200).json({
    success: true,
    data: result,
  })
})

/**
 * GET /api/recruiter/jobs/:jobId/board
 * Phase 3.3: Returns dynamic HiringPipeline columns + grouped candidate cards for a single owned job.
 * Uses batched queries with .lean() and strict projections (zero N+1 queries).
 */
export const getJobBoard = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const jobId = typeof req.params.jobId === 'string' ? req.params.jobId.trim() : ''
  if (!jobId) {
    throw new AppError('Valid jobId parameter is required.', 400, 'BAD_REQUEST')
  }

  // Verifies job existence (404), ownership (403), and idempotently resolves/initializes HiringPipeline
  const pipeline = await pipelineService.resolveOrInitializeJobPipeline(recruiterId, jobId)
  const orderedStages = [...(pipeline.stages || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

  // Batched query 1: job applications (excluding candidate-withdrawn from active Kanban columns)
  const apps = await Application.find({
    jobId,
    recruiterId,
    status: { $ne: APPLICATION_STATUS.WITHDRAWN },
  })
    .select(
      'id jobId studentId studentName status currentStageId matchScore appliedAt updatedAt rejectionReason'
    )
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean()

  // Batched query 2: minimal student profile enrichment (no resume blobs, no embeddings, no PII leaks)
  const studentIds = Array.from(new Set(apps.map((a) => a.studentId).filter(Boolean)))
  const profiles =
    studentIds.length > 0
      ? await StudentProfile.find({ userId: { $in: studentIds } })
          .select('userId fullName avatarUrl college headline skills normalizedSkills')
          .lean()
      : []
  const profileByUserId = new Map(profiles.map((p) => [p.userId, p]))

  const stageById = new Map(orderedStages.map((s) => [s.stageId, s]))
  const columnsByStageId = new Map(
    orderedStages.map((st) => [
      st.stageId,
      {
        stageId: st.stageId,
        name: st.name,
        canonicalCategory: st.canonicalCategory,
        color: st.color || '#6366F1',
        order: st.order,
        isTerminal: Boolean(st.isTerminal),
        allowedNextStageIds: Array.isArray(st.allowedNextStageIds) ? st.allowedNextStageIds : [],
        autoNotifyCandidate: st.autoNotifyCandidate !== false,
        count: 0,
        candidates: [],
      },
    ])
  )

  for (const app of apps) {
    const canonicalStatus = normalizeApplicationStatus(app.status) || APPLICATION_STATUS.APPLIED
    const resolvedStage =
      (app.currentStageId && stageById.get(app.currentStageId)) ||
      orderedStages.find((s) => s.canonicalCategory === canonicalStatus) ||
      orderedStages[0]

    if (!resolvedStage) continue
    const col = columnsByStageId.get(resolvedStage.stageId)
    if (!col) continue

    const profile = profileByUserId.get(app.studentId) || null
    const rawSkills =
      Array.isArray(profile?.normalizedSkills) && profile.normalizedSkills.length > 0
        ? profile.normalizedSkills.map((ns) => ns.canonicalName).filter(Boolean)
        : Array.isArray(profile?.skills)
        ? profile.skills.filter(Boolean)
        : []
    const topSkills = Array.from(new Set(rawSkills)).slice(0, 5)

    col.candidates.push({
      id: app.id,
      applicationId: app.id,
      studentId: app.studentId,
      candidateName: app.studentName || profile?.fullName || 'Candidate',
      avatarUrl: profile?.avatarUrl || null,
      college: profile?.college || null,
      headline: profile?.headline || null,
      currentStageId: resolvedStage.stageId,
      stageName: resolvedStage.name,
      canonicalCategory: resolvedStage.canonicalCategory,
      matchScore: typeof app.matchScore === 'number' ? app.matchScore : null,
      topSkills,
      appliedAt: app.appliedAt ? new Date(app.appliedAt).toISOString() : null,
      updatedAt: app.updatedAt ? new Date(app.updatedAt).toISOString() : null,
      rejectionReason: app.rejectionReason || null,
    })
    col.count += 1
  }

  const columns = orderedStages.map((st) => columnsByStageId.get(st.stageId))

  return res.status(200).json({
    success: true,
    data: {
      jobId,
      pipeline: {
        id: pipeline.id,
        name: pipeline.name,
        stages: orderedStages,
      },
      columns,
      totalCandidates: apps.length,
    },
  })
})

export const createJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const { title, description } = req.body

  if (!title || !title.trim()) {
    throw new AppError('Job title is required', 400, 'VALIDATION_ERROR')
  }
  if (!description || !description.trim()) {
    throw new AppError('Job description is required', 400, 'VALIDATION_ERROR')
  }

  const newJob = await recruiterStore.createJob(recruiterId, req.body)

  // Phase 3.2: Assign independent job-specific hiring pipeline when MongoDB is active
  if (isDatabaseConnected()) {
    const templateId = req.body.pipelineTemplateId || req.body.pipelineId || null
    const customPipeline = req.body.customPipeline || null
    const saveAsTemplate = Boolean(req.body.savePipelineAsTemplate)
    const templateName = req.body.pipelineTemplateName || ''

    if (templateId || customPipeline) {
      const assigned = await pipelineService.assignPipelineToJob(recruiterId, newJob.id, {
        templateId,
        customPipeline,
        saveAsTemplate,
        templateName,
      })
      newJob.pipelineId = assigned.id
    } else {
      const assigned = await pipelineService.resolveOrInitializeJobPipeline(recruiterId, newJob.id)
      newJob.pipelineId = assigned.id
    }
  }

  scheduleJobEmbeddingRefresh(newJob.id, req.body)

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'JOB_CREATED',
    targetType: 'job',
    targetId: newJob.id,
    ipAddress: req.ip,
    metadata: { title: newJob.title, status: newJob.status },
  })

  return res.status(201).json({
    success: true,
    data: newJob,
    message:
      newJob.status === 'Draft'
        ? 'Job saved as draft successfully'
        : 'Job published successfully to candidate marketplace',
  })
})

export const updateJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const { id: jobId } = req.params
  if (!jobId) {
    throw new AppError('Job ID is required', 400, 'BAD_REQUEST')
  }

  const updatedJob = await recruiterStore.updateJob(recruiterId, jobId, req.body)
  scheduleJobEmbeddingRefresh(jobId, req.body)

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'JOB_UPDATED',
    targetType: 'job',
    targetId: jobId,
    ipAddress: req.ip,
    metadata: { title: updatedJob.title },
  })

  return res.status(200).json({
    success: true,
    data: updatedJob,
    message: 'Job details updated successfully',
  })
})

export const publishJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const { id: jobId } = req.params

  const publishedJob = await recruiterStore.publishJob(recruiterId, jobId)

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'JOB_PUBLISHED',
    targetType: 'job',
    targetId: jobId,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    data: publishedJob,
    message: `Job '${publishedJob.title}' has been published and is now Active.`,
  })
})

export const closeJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const { id: jobId } = req.params

  const closedJob = await recruiterStore.closeJob(recruiterId, jobId)

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'JOB_CLOSED',
    targetType: 'job',
    targetId: jobId,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    data: closedJob,
    message: `Job '${closedJob.title}' has been closed for new applications.`,
  })
})

export const deleteJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const { id: jobId } = req.params

  const result = await recruiterStore.deleteJob(recruiterId, jobId)

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'JOB_DELETED',
    targetType: 'job',
    targetId: jobId,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    data: result,
    message: result.message,
  })
})

export const getRecruiterCandidates = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { jobId, stage, search } = req.query
  const candidates = await recruiterStore.getRecruiterApplications(req.user.id, { jobId, stage, search })
  return res.status(200).json({
    success: true,
    data: candidates,
  })
})

export const getRecruiterCandidateById = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const candidate = await recruiterStore.getCandidateById(req.user.id, req.params.id)
  return res.status(200).json({
    success: true,
    data: candidate,
  })
})

export const updateCandidateStage = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const { id: applicationId } = req.params
  const { stage, reason, note, overrideTerminal, offerDetails } = req.body

  if (!stage) {
    throw new AppError('Candidate stage is required', 400, 'INVALID_STAGE_TRANSITION')
  }

  const result = await pipelineStateMachine.transitionStage({
    recruiterId,
    applicationId,
    toStage: stage,
    reason,
    note,
    overrideTerminal: Boolean(overrideTerminal),
    offerDetails,
    actorId: recruiterId,
    actorRole: req.user.role || 'recruiter',
  })

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'CANDIDATE_STAGE_UPDATED',
    targetType: 'application',
    targetId: applicationId,
    ipAddress: req.ip,
    metadata: {
      fromStage: result.fromStage,
      toStage: result.toStage,
      stage: result.stageLabel,
      overrideTerminal: result.overrideTerminal,
      candidate: result.candidate.candidateName,
    },
  })

  return res.status(200).json({
    success: true,
    data: result.candidate,
    candidate: result.candidate,
    message: `Candidate stage moved to ${result.stageLabel}`,
  })
})

export const bulkUpdateStage = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const { applicationIds, stage, reason, note, overrideTerminal, offerDetails } = req.body

  const result = await pipelineStateMachine.bulkTransitionStages({
    recruiterId,
    applicationIds,
    toStage: stage,
    reason,
    note,
    overrideTerminal: Boolean(overrideTerminal),
    offerDetails,
    actorId: recruiterId,
    actorRole: req.user.role || 'recruiter',
  })

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'CANDIDATE_STAGE_BULK_UPDATED',
    targetType: 'application',
    targetId: result.updatedApplicationIds.join(',').slice(0, 120),
    ipAddress: req.ip,
    metadata: {
      updatedCount: result.updatedCount,
      stage: result.stage,
      stageLabel: result.stageLabel,
      overrideTerminal: Boolean(overrideTerminal),
    },
  })

  return res.status(200).json({
    success: true,
    data: result,
    message: `${result.updatedCount} candidate application(s) moved to ${result.stageLabel}`,
  })
})

export const scheduleInterview = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const authorName = req.user.fullName || req.user.name || 'Recruiter'
  const { id: applicationId } = req.params
  const {
    interviewDate,
    interviewTime,
    interviewMode,
    meetingUrl,
    instructions,
    roundName,
    durationMinutes,
    timezone,
    interviewers,
  } = req.body

  if (!interviewDate || !interviewDate.trim()) {
    throw new AppError('Interview date is required', 400, 'VALIDATION_ERROR')
  }
  if (!interviewTime || !interviewTime.trim()) {
    throw new AppError('Interview time is required', 400, 'VALIDATION_ERROR')
  }

  let updated
  let createdRound = null
  if (isDatabaseConnected()) {
    createdRound = await interviewService.scheduleLegacyRound(
      recruiterId,
      applicationId,
      {
        interviewDate,
        interviewTime,
        interviewMode,
        meetingUrl,
        instructions,
        roundName,
        durationMinutes,
        timezone,
        interviewers,
      },
      { fullName: authorName, email: req.user.email || '' }
    )
    updated = await recruiterStore.getCandidateById(recruiterId, applicationId)
  } else {
    updated = await recruiterStore.scheduleInterview(
      recruiterId,
      applicationId,
      { interviewDate, interviewTime, interviewMode, meetingUrl, instructions },
      authorName
    )
  }

  await auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'INTERVIEW_SCHEDULED',
    targetType: 'application',
    targetId: applicationId,
    ipAddress: req.ip,
    metadata: {
      interviewDate,
      interviewTime,
      interviewId: createdRound?.id || null,
      roundNumber: createdRound?.roundNumber || 1,
      candidate: updated.candidateName,
    },
  })

  return res.status(200).json({
    success: true,
    data: updated,
    interviewRound: createdRound,
    message: `Interview scheduled successfully for ${updated.candidateName}`,
  })
})

export const addCandidateNote = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const recruiterId = req.user.id
  const authorName = req.user.fullName || req.user.name || 'Recruiter'
  const { id: applicationId } = req.params
  const noteText = req.body.text || req.body.note

  if (!noteText || !noteText.trim()) {
    throw new AppError('Note content cannot be blank', 400, 'VALIDATION_ERROR')
  }

  const result = await recruiterStore.addCandidateNote(recruiterId, applicationId, noteText, authorName)

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'CANDIDATE_NOTE_ADDED',
    targetType: 'application',
    targetId: applicationId,
    ipAddress: req.ip,
  })

  return res.status(201).json({
    success: true,
    data: result.note,
    application: result.application,
    message: 'Candidate note saved successfully',
  })
})
