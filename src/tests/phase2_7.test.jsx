import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AdminReports } from '../pages/admin/AdminReports'
import { analyticsService } from '../services/analyticsService'
import { adminService } from '../services/adminService'

const POPULATED_REC_ANALYTICS = {
  summary: {
    impressions: 320,
    clicks: 80,
    saves: 32,
    applies: 24,
    dismissals: 16,
    totalEvents: 472,
    ctr: 25.0,
    saveRate: 10.0,
    applyConversionRate: 7.5,
    dismissRate: 5.0,
    clickToApplyRate: 30.0,
    avgMatchScoreByAction: { impression: 78.4, click: 84.1, apply: 88.6 },
  },
  byRank: [
    { rank: 1, impressions: 100, clicks: 40, saves: 15, applies: 12, dismissals: 2, ctr: 40, saveRate: 15, applyConversionRate: 12, dismissRate: 2 },
    { rank: 2, impressions: 90, clicks: 22, saves: 10, applies: 7, dismissals: 4, ctr: 24.44, saveRate: 11.11, applyConversionRate: 7.78, dismissRate: 4.44 },
    { rank: 3, impressions: 70, clicks: 12, saves: 5, applies: 4, dismissals: 6, ctr: 17.14, saveRate: 7.14, applyConversionRate: 5.71, dismissRate: 8.57 },
  ],
  trends: [
    { date: '2026-04-01', impressions: 150, clicks: 35, saves: 14, applies: 10, dismissals: 7, ctr: 23.33, saveRate: 9.33, applyConversionRate: 6.67, dismissRate: 4.67 },
    { date: '2026-04-02', impressions: 170, clicks: 45, saves: 18, applies: 14, dismissals: 9, ctr: 26.47, saveRate: 10.59, applyConversionRate: 8.24, dismissRate: 5.29 },
  ],
  meta: {
    range: '30d',
    startDate: '2026-03-04T00:00:00.000Z',
    endDate: '2026-04-03T00:00:00.000Z',
    hasData: true,
  },
}

const EMPTY_REC_ANALYTICS = {
  summary: {
    impressions: 0,
    clicks: 0,
    saves: 0,
    applies: 0,
    dismissals: 0,
    totalEvents: 0,
    ctr: 0,
    saveRate: 0,
    applyConversionRate: 0,
    dismissRate: 0,
    clickToApplyRate: 0,
    avgMatchScoreByAction: {},
  },
  byRank: [],
  trends: [],
  meta: {
    range: '30d',
    startDate: null,
    endDate: '2026-04-03T00:00:00.000Z',
    hasData: false,
  },
}

describe('Phase 2.7 — AdminReports Recommendation Quality UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    adminService.getAuditLogs.mockResolvedValue([
      { id: 'log-1', action: 'Approved Job', adminName: 'Admin One', targetType: 'Job', timestamp: '2026-04-02' },
    ])
    analyticsService.getAdminAnalytics.mockResolvedValue({
      metrics: {
        totalUsers: 120,
        totalStudents: 95,
        totalRecruiters: 25,
        totalJobs: 30,
        activeJobs: 22,
        totalApplications: 410,
        placementRate: '38.0%',
        avgTimeToFulfill: '14 days',
      },
      userGrowth: [{ period: 'Apr 2026', students: 95, recruiters: 25, total: 120 }],
      jobListingTrends: [{ period: 'Apr 2026', active: 22, draft: 4, closed: 4 }],
      applicationTrends: [{ period: 'Apr 2026', applications: 410, interviews: 52 }],
      platformActivity: [{ activity: 'Job Approvals', count: 14 }],
    })
  })

  it('renders Recommendation Quality summary cards and charts from real API data', async () => {
    analyticsService.getRecommendationAnalytics.mockResolvedValue(POPULATED_REC_ANALYTICS)

    render(<AdminReports />)

    expect(await screen.findByText('Recommendation Quality')).toBeInTheDocument()
    expect(await screen.findByTestId('recommendation-quality-data')).toBeInTheDocument()

    // Verify all 5 summary KPI cards reflect API values
    expect(screen.getByText('320')).toBeInTheDocument()
    expect(screen.getByText('25.00%')).toBeInTheDocument()
    expect(screen.getByText('10.00%')).toBeInTheDocument()
    expect(screen.getByText('7.50%')).toBeInTheDocument()
    expect(screen.getByText('5.00%')).toBeInTheDocument()

    // Verify chart headings
    expect(screen.getByText('Engagement & Conversion Trends Over Time')).toBeInTheDocument()
    expect(screen.getByText('Engagement by Recommendation Rank')).toBeInTheDocument()
    expect(analyticsService.getRecommendationAnalytics).toHaveBeenCalledWith('30d')
  })

  it('refetches recommendation analytics when the admin switches date range filters', async () => {
    analyticsService.getRecommendationAnalytics.mockResolvedValue(POPULATED_REC_ANALYTICS)

    render(<AdminReports />)
    await screen.findByTestId('recommendation-quality-data')

    fireEvent.click(screen.getByRole('button', { name: '7D' }))
    await waitFor(() => {
      expect(analyticsService.getRecommendationAnalytics).toHaveBeenCalledWith('7d')
    })

    fireEvent.click(screen.getByRole('button', { name: 'All Time' }))
    await waitFor(() => {
      expect(analyticsService.getRecommendationAnalytics).toHaveBeenCalledWith('all')
    })
  })

  it('displays an honest empty state when no recommendation feedback exists', async () => {
    analyticsService.getRecommendationAnalytics.mockResolvedValue(EMPTY_REC_ANALYTICS)

    render(<AdminReports />)

    expect(await screen.findByTestId('recommendation-quality-empty')).toBeInTheDocument()
    expect(screen.getByText(/No recommendation engagement data recorded yet/i)).toBeInTheDocument()
  })

  it('displays an error state and supports retrying when the API fails', async () => {
    analyticsService.getRecommendationAnalytics
      .mockRejectedValueOnce(new Error('Service temporarily unavailable'))
      .mockResolvedValueOnce(POPULATED_REC_ANALYTICS)

    render(<AdminReports />)

    expect(await screen.findByTestId('recommendation-quality-error')).toBeInTheDocument()
    expect(screen.getByText(/Service temporarily unavailable/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }))
    expect(await screen.findByTestId('recommendation-quality-data')).toBeInTheDocument()
    expect(analyticsService.getRecommendationAnalytics).toHaveBeenCalledTimes(2)
  })

  it('preserves existing Audit Trail tab navigation without regressions', async () => {
    analyticsService.getRecommendationAnalytics.mockResolvedValue(POPULATED_REC_ANALYTICS)

    render(<AdminReports />)
    await screen.findByTestId('recommendation-quality-data')

    fireEvent.click(screen.getByRole('button', { name: /Audit Trail/i }))
    expect(await screen.findByText('Administrative Action Audit Trail')).toBeInTheDocument()
    expect(screen.getByText('Approved Job')).toBeInTheDocument()
  })
})
