import { recruiterStore } from '../db/recruiterStore.js'
import { pipelineStateMachine } from '../services/pipelineStateMachine.js'
import { pipelineService } from '../services/pipelineService.js'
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
  const { interviewDate, interviewTime, interviewMode, meetingUrl, instructions } = req.body

  if (!interviewDate || !interviewDate.trim()) {
    throw new AppError('Interview date is required', 400, 'VALIDATION_ERROR')
  }
  if (!interviewTime || !interviewTime.trim()) {
    throw new AppError('Interview time is required', 400, 'VALIDATION_ERROR')
  }

  const updated = await recruiterStore.scheduleInterview(
    recruiterId,
    applicationId,
    { interviewDate, interviewTime, interviewMode, meetingUrl, instructions },
    authorName
  )

  auditLogger.log({
    actorId: recruiterId,
    actorRole: req.user.role,
    action: 'INTERVIEW_SCHEDULED',
    targetType: 'application',
    targetId: applicationId,
    ipAddress: req.ip,
    metadata: { interviewDate, interviewTime, candidate: updated.candidateName },
  })

  return res.status(200).json({
    success: true,
    data: updated,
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
