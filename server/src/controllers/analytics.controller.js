import { analyticsStore } from '../db/analyticsStore.js'
import { RecommendationFeedback } from '../models/RecommendationFeedback.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const VALID_RECOMMENDATION_RANGES = Object.freeze({
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: null,
})

/**
 * Safely compute percentage rate (numerator / denominator * 100) rounded to 2 decimals.
 * Never returns NaN or Infinity when denominator is 0 or invalid.
 */
export function computeSafeRate(numerator, denominator) {
  const num = Number(numerator || 0)
  const den = Number(denominator || 0)
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
    return 0
  }
  return Number(((num / den) * 100).toFixed(2))
}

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

/**
 * GET /api/admin/analytics/recommendations?range=7d|30d|90d|all
 * Aggregates online recommendation engagement metrics from RecommendationFeedback.
 * Uses the existing { createdAt: -1, action: 1 } compound index via $match + $facet.
 */
export const getRecommendationAnalytics = asyncHandler(async (req, res) => {
  const rawRange = req.query.range === undefined || req.query.range === ''
    ? '30d'
    : String(req.query.range).trim().toLowerCase()

  if (!Object.prototype.hasOwnProperty.call(VALID_RECOMMENDATION_RANGES, rawRange)) {
    throw new AppError(
      `Invalid range "${rawRange}". Allowed values: 7d, 30d, 90d, all.`,
      400,
      'INVALID_QUERY_PARAM'
    )
  }

  const now = new Date()
  const days = VALID_RECOMMENDATION_RANGES[rawRange]
  const startDate = days ? new Date(now.getTime() - days * 24 * 60 * 60 * 1000) : null

  const matchStage = startDate ? { createdAt: { $gte: startDate } } : {}

  const [facetResult] = await RecommendationFeedback.aggregate([
    { $match: matchStage },
    {
      $facet: {
        summaryByAction: [
          {
            $group: {
              _id: '$action',
              count: { $sum: 1 },
              avgMatchScore: { $avg: '$matchScore' },
            },
          },
        ],
        byRank: [
          {
            $match: {
              rankPosition: { $type: 'number', $gte: 1, $lte: 20 },
            },
          },
          {
            $group: {
              _id: '$rankPosition',
              impressions: { $sum: { $cond: [{ $eq: ['$action', 'impression'] }, 1, 0] } },
              clicks: { $sum: { $cond: [{ $eq: ['$action', 'click'] }, 1, 0] } },
              saves: { $sum: { $cond: [{ $eq: ['$action', 'save'] }, 1, 0] } },
              applies: { $sum: { $cond: [{ $eq: ['$action', 'apply'] }, 1, 0] } },
              dismissals: { $sum: { $cond: [{ $eq: ['$action', 'dismiss'] }, 1, 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ],
        trends: [
          {
            $group: {
              _id: {
                $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
              },
              impressions: { $sum: { $cond: [{ $eq: ['$action', 'impression'] }, 1, 0] } },
              clicks: { $sum: { $cond: [{ $eq: ['$action', 'click'] }, 1, 0] } },
              saves: { $sum: { $cond: [{ $eq: ['$action', 'save'] }, 1, 0] } },
              applies: { $sum: { $cond: [{ $eq: ['$action', 'apply'] }, 1, 0] } },
              dismissals: { $sum: { $cond: [{ $eq: ['$action', 'dismiss'] }, 1, 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ])

  const actionCounts = {
    impression: 0,
    click: 0,
    save: 0,
    apply: 0,
    dismiss: 0,
  }
  const avgMatchScoreByAction = {}

  for (const row of facetResult?.summaryByAction || []) {
    if (Object.prototype.hasOwnProperty.call(actionCounts, row._id)) {
      actionCounts[row._id] = row.count
      if (typeof row.avgMatchScore === 'number' && Number.isFinite(row.avgMatchScore)) {
        avgMatchScoreByAction[row._id] = Number(row.avgMatchScore.toFixed(1))
      }
    }
  }

  const impressions = actionCounts.impression
  const clicks = actionCounts.click
  const saves = actionCounts.save
  const applies = actionCounts.apply
  const dismissals = actionCounts.dismiss
  const totalEvents = impressions + clicks + saves + applies + dismissals

  const summary = {
    impressions,
    clicks,
    saves,
    applies,
    dismissals,
    totalEvents,
    ctr: computeSafeRate(clicks, impressions),
    saveRate: computeSafeRate(saves, impressions),
    applyConversionRate: computeSafeRate(applies, impressions),
    dismissRate: computeSafeRate(dismissals, impressions),
    clickToApplyRate: computeSafeRate(applies, clicks),
    avgMatchScoreByAction,
  }

  const byRank = (facetResult?.byRank || []).map((row) => ({
    rank: row._id,
    impressions: row.impressions,
    clicks: row.clicks,
    saves: row.saves,
    applies: row.applies,
    dismissals: row.dismissals,
    ctr: computeSafeRate(row.clicks, row.impressions),
    saveRate: computeSafeRate(row.saves, row.impressions),
    applyConversionRate: computeSafeRate(row.applies, row.impressions),
    dismissRate: computeSafeRate(row.dismissals, row.impressions),
  }))

  const trends = (facetResult?.trends || []).map((row) => ({
    date: row._id,
    impressions: row.impressions,
    clicks: row.clicks,
    saves: row.saves,
    applies: row.applies,
    dismissals: row.dismissals,
    ctr: computeSafeRate(row.clicks, row.impressions),
    saveRate: computeSafeRate(row.saves, row.impressions),
    applyConversionRate: computeSafeRate(row.applies, row.impressions),
    dismissRate: computeSafeRate(row.dismissals, row.impressions),
  }))

  const data = {
    summary,
    byRank,
    trends,
    meta: {
      range: rawRange,
      startDate: startDate ? startDate.toISOString() : null,
      endDate: now.toISOString(),
      hasData: totalEvents > 0,
      note: 'Online engagement metrics track user interactions (impressions, clicks, saves, applications, dismissals) and complement offline relevance evaluation.',
    },
  }

  res.json({
    success: true,
    data,
    analytics: data,
  })
})
