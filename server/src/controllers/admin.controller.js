import { adminStore } from '../db/adminStore.js'
import { auditLogger } from '../services/auditLogger.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const getAdminDashboard = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const dashboard = await adminStore.getDashboard()
  return res.status(200).json({
    success: true,
    data: dashboard,
  })
})

export const getAdminUsers = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { role, status, search, page, limit } = req.query
  const result = await adminStore.getUsers({ role, status, search, page, limit })

  return res.status(200).json({
    success: true,
    data: result.users,
    pagination: result.pagination,
    counts: result.counts,
  })
})

export const suspendUser = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const adminId = req.user.id
  const { id: userId } = req.params
  const { reason } = req.body

  const updated = await adminStore.suspendUser(adminId, userId, reason)

  await auditLogger.log({
    actorId: adminId,
    actorRole: req.user.role,
    action: 'ADMIN_USER_SUSPENDED',
    targetType: 'user',
    targetId: userId,
    ipAddress: req.ip,
    metadata: { reason, targetName: updated.fullName },
  })

  return res.status(200).json({
    success: true,
    data: updated,
    message: `Account for ${updated.fullName} has been suspended.`,
  })
})

export const activateUser = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const adminId = req.user.id
  const { id: userId } = req.params

  const updated = await adminStore.activateUser(adminId, userId)

  await auditLogger.log({
    actorId: adminId,
    actorRole: req.user.role,
    action: 'ADMIN_USER_ACTIVATED',
    targetType: 'user',
    targetId: userId,
    ipAddress: req.ip,
    metadata: { targetName: updated.fullName },
  })

  return res.status(200).json({
    success: true,
    data: updated,
    message: `Account for ${updated.fullName} has been reactivated.`,
  })
})

export const getAdminJobs = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { status, search, page, limit } = req.query
  const result = await adminStore.getJobs({ status, search, page, limit })

  return res.status(200).json({
    success: true,
    data: result.jobs,
    pagination: result.pagination,
  })
})

export const approveJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const adminId = req.user.id
  const { id: jobId } = req.params

  const result = await adminStore.approveJob(adminId, jobId)

  await auditLogger.log({
    actorId: adminId,
    actorRole: req.user.role,
    action: 'ADMIN_JOB_APPROVED',
    targetType: 'job',
    targetId: jobId,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    message: result.message,
  })
})

export const removeJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const adminId = req.user.id
  const { id: jobId } = req.params
  const { reason } = req.body

  const result = await adminStore.removeJob(adminId, jobId, reason)

  await auditLogger.log({
    actorId: adminId,
    actorRole: req.user.role,
    action: 'ADMIN_JOB_REMOVED',
    targetType: 'job',
    targetId: jobId,
    ipAddress: req.ip,
    metadata: { reason },
  })

  return res.status(200).json({
    success: true,
    message: result.message,
  })
})

export const getAuditLogs = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { page, limit } = req.query
  const logs = await adminStore.getAuditLogs({ page, limit })
  return res.status(200).json({
    success: true,
    data: logs,
  })
})

export const getAdminSettings = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const settings = await adminStore.getSettings()
  return res.status(200).json({
    success: true,
    data: settings,
  })
})

export const updateAdminSettings = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const adminId = req.user.id
  const updated = await adminStore.updateSettings(adminId, req.body)

  await auditLogger.log({
    actorId: adminId,
    actorRole: req.user.role,
    action: 'ADMIN_SETTINGS_UPDATED',
    targetType: 'settings',
    targetId: 'global',
    ipAddress: req.ip,
    metadata: req.body,
  })

  return res.status(200).json({
    success: true,
    data: updated,
    message: 'Platform settings updated successfully',
  })
})
