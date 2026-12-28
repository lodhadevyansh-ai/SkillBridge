import { analyticsStore } from '../db/analyticsStore.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export const getStudentAnalytics = asyncHandler(async (req, res) => {
  const studentId = req.user.id
  const data = await analyticsStore.getStudentAnalytics(studentId)
  res.json({
    success: true,
    data,
    analytics: data,
  })
})

export const getRecruiterAnalytics = asyncHandler(async (req, res) => {
  const recruiterId = req.user.id
  const data = await analyticsStore.getRecruiterAnalytics(recruiterId)
  res.json({
    success: true,
    data,
    analytics: data,
  })
})

export const getAdminAnalytics = asyncHandler(async (req, res) => {
  const data = await analyticsStore.getAdminAnalytics()
  res.json({
    success: true,
    data,
    analytics: data,
  })
})
