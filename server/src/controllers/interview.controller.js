import { interviewService } from '../services/interviewService.js'
import { auditLogger } from '../services/auditLogger.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const scheduleInterview = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const interview = await interviewService.scheduleInterview(req.user.id, req.body, {
    fullName: req.user.fullName || req.user.name || 'Recruiter',
    email: req.user.email || '',
  })

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'INTERVIEW_ROUND_SCHEDULED',
    targetType: 'interview',
    targetId: interview.id,
    ipAddress: req.ip,
    metadata: {
      applicationId: interview.applicationId,
      roundNumber: interview.roundNumber,
      roundName: interview.roundName,
      scheduledAt: interview.scheduledAt,
    },
  })

  return res.status(201).json({
    success: true,
    data: interview,
    interview,
    message: `Round ${interview.roundNumber} (${interview.roundName}) scheduled successfully.`,
  })
})

export const getApplicationInterviews = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const interviews = await interviewService.getApplicationInterviews(
    req.params.applicationId,
    req.user
  )

  return res.status(200).json({
    success: true,
    data: interviews,
    interviews,
  })
})

export const getStudentInterviews = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const interviews = await interviewService.getStudentInterviews(req.user.id)

  return res.status(200).json({
    success: true,
    data: interviews,
    interviews,
  })
})

export const rescheduleInterview = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const updated = await interviewService.rescheduleInterview(
    req.user.id,
    req.params.id,
    req.body,
    {
      fullName: req.user.fullName || req.user.name || 'Recruiter',
      email: req.user.email || '',
    }
  )

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'INTERVIEW_RESCHEDULED',
    targetType: 'interview',
    targetId: updated.id,
    ipAddress: req.ip,
    metadata: {
      applicationId: updated.applicationId,
      roundNumber: updated.roundNumber,
      scheduledAt: updated.scheduledAt,
      reason: req.body.reason,
    },
  })

  return res.status(200).json({
    success: true,
    data: updated,
    interview: updated,
    message: `Round ${updated.roundNumber} (${updated.roundName}) rescheduled successfully.`,
  })
})

export const submitInterviewFeedback = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const { interview, isUpdate } = await interviewService.submitFeedback(
    req.user.id,
    req.params.id,
    req.body
  )

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: isUpdate ? 'INTERVIEW_FEEDBACK_UPDATED' : 'INTERVIEW_FEEDBACK_SUBMITTED',
    targetType: 'interview',
    targetId: interview.id,
    ipAddress: req.ip,
    metadata: {
      applicationId: interview.applicationId,
      roundNumber: interview.roundNumber,
      overallRating: interview.feedback?.overallRating,
      recommendation: interview.feedback?.recommendation,
    },
  })

  return res.status(200).json({
    success: true,
    data: interview,
    interview,
    message: isUpdate
      ? 'Interview feedback updated successfully.'
      : 'Interview feedback submitted successfully.',
  })
})

export const downloadInterviewIcs = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const { filename, content, contentType } = await interviewService.generateInterviewIcsFile(
    req.params.id,
    req.user
  )

  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  return res.status(200).send(content)
})
