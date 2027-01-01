import { assessmentService } from '../services/assessmentService.js'
import { auditLogger } from '../services/auditLogger.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const createAssessment = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const assessment = await assessmentService.createAssessment(req.user.id, req.body)

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'ASSESSMENT_CREATED',
    targetType: 'assessment',
    targetId: assessment.id,
    ipAddress: req.ip,
    metadata: { jobId: assessment.jobId, title: assessment.title, type: assessment.type },
  })

  return res.status(201).json({
    success: true,
    data: assessment,
    assessment,
    message: `Assessment '${assessment.title}' created successfully.`,
  })
})

export const listJobAssessments = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const result = await assessmentService.listJobAssessments(req.user.id, req.params.jobId)
  return res.status(200).json({
    success: true,
    data: result,
  })
})

export const assignAssessment = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const result = await assessmentService.assignAssessment(
    req.user.id,
    req.params.id,
    req.body
  )

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'ASSESSMENT_ASSIGNED',
    targetType: 'assessment',
    targetId: req.params.id,
    ipAddress: req.ip,
    metadata: {
      assignedCount: result.assignedCount,
      dueAt: result.dueAt,
    },
  })

  return res.status(201).json({
    success: true,
    data: result,
    message: `Assessment assigned to ${result.assignedCount} candidate(s).`,
  })
})

export const getStudentAssessments = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const result = await assessmentService.getStudentAssessments(req.user.id, req.query)
  return res.status(200).json({
    success: true,
    data: result.assessments,
    assessments: result.assessments,
    pagination: result.pagination,
  })
})

export const submitAssessment = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const submission = await assessmentService.submitAssessment(
    req.user.id,
    req.params.id,
    req.body
  )

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'ASSESSMENT_SUBMITTED',
    targetType: 'assessment_submission',
    targetId: submission.id,
    ipAddress: req.ip,
    metadata: { assessmentId: submission.assessmentId },
  })

  return res.status(200).json({
    success: true,
    data: submission,
    submission,
    message: 'Assessment submitted successfully.',
  })
})

export const gradeSubmission = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const result = await assessmentService.gradeSubmission(
    req.user.id,
    req.params.id,
    req.body
  )

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'ASSESSMENT_GRADED',
    targetType: 'assessment_submission',
    targetId: result.submission.id,
    ipAddress: req.ip,
    metadata: {
      score: result.submission.score,
      passed: result.submission.passed,
      autoAdvanced: result.autoAdvanceResult?.advanced || false,
    },
  })

  return res.status(200).json({
    success: true,
    data: result.submission,
    submission: result.submission,
    autoAdvanceResult: result.autoAdvanceResult,
    message: result.autoAdvanceResult?.warning
      ? result.autoAdvanceResult.warning
      : result.autoAdvanceResult?.advanced
      ? `Submission graded and candidate automatically advanced to ${result.autoAdvanceResult.targetStageName}.`
      : 'Submission graded successfully.',
  })
})
