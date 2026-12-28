import { studentStore } from '../db/studentStore.js'
import { auditLogger } from '../services/auditLogger.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const getStudentApplications = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const studentId = req.user.id
  const { status, search } = req.query

  const [applications, stats] = await Promise.all([
    studentStore.getApplications(studentId, {
      status: status || 'all',
      search: search || '',
    }),
    studentStore.getApplicationStats(studentId),
  ])

  return res.status(200).json({
    success: true,
    data: {
      applications,
      stats,
    },
  })
})

export const getApplicationDetails = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const studentId = req.user.id
  const { id } = req.params

  const application = await studentStore.getApplicationById(studentId, id)
  if (!application) {
    throw new AppError(`Application with ID '${id}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }

  return res.status(200).json({
    success: true,
    data: application,
  })
})

export const withdrawApplication = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const studentId = req.user.id
  const { id } = req.params
  const { reason } = req.body || {}

  const updated = await studentStore.withdrawApplication(studentId, id, reason)

  auditLogger.log({
    actorId: studentId,
    actorRole: req.user.role,
    action: 'APPLICATION_WITHDRAWN',
    targetType: 'application',
    targetId: id,
    ipAddress: req.ip,
    metadata: { reason },
  })

  return res.status(200).json({
    success: true,
    message: 'Application has been successfully withdrawn.',
    data: updated,
  })
})
