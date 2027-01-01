import { apiClient } from './apiClient'

export const studentService = {
  /**
   * Fetches the complete aggregated dashboard payload for the current authenticated student
   */
  async getDashboard() {
    try {
      const response = await apiClient.get('/student/dashboard')
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to load dashboard data')
    } catch (err) {
      // In development fallback, if server is completely offline or no network
      if (err.code === 'ERR_NETWORK' || !err.response) {
        console.warn('Backend server unreachable; fallback to initial state', err.message)
      }
      throw err
    }
  },

  /**
   * Toggles bookmark / save state for a job
   */
  async toggleSaveJob(jobId) {
    try {
      const response = await apiClient.post(`/student/jobs/${jobId}/save`)
      return response.data
    } catch (err) {
      console.error('Error toggling job bookmark:', err)
      throw err
    }
  },

  /**
   * Fetches applications for the student
   */
  async getApplications() {
    try {
      const response = await apiClient.get('/student/applications')
      return response.data?.data || []
    } catch (err) {
      console.error('Error fetching applications:', err)
      throw err
    }
  },

  /**
   * Fetches centralized dashboard stats for the current student
   */
  async getDashboardStats() {
    try {
      const response = await apiClient.get('/student/dashboard/stats')
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to load student stats')
    } catch (err) {
      console.error('Error fetching student stats:', err)
      throw err
    }
  },

  /**
   * Fetches personalized ranked job recommendations for the authenticated student
   */
  async getRecommendations({
    page = 1,
    limit = 10,
    type = 'all',
    arrangement = 'all',
    location = 'all',
    search = '',
  } = {}) {
    const params = new URLSearchParams()
    params.set('page', String(page))
    params.set('limit', String(limit))
    if (type && type !== 'all') params.set('type', type)
    if (arrangement && arrangement !== 'all') params.set('arrangement', arrangement)
    if (location && location !== 'all') params.set('location', location)
    if (search && search.trim()) params.set('search', search.trim())

    const response = await apiClient.get(`/student/recommendations?${params.toString()}`)
    if (response.data && response.data.success) {
      return response.data.data
    }
    throw new Error(response.data?.message || 'Failed to load recommendations')
  },

  /**
   * Submits behavioral feedback (click, save, apply, dismiss) for a recommended job
   */
  async submitRecommendationFeedback(jobId, action, reason = null, metadata = {}) {
    const payload = {
      impressionId: metadata.impressionId,
      rankPosition: metadata.rankPosition || 1,
      matchScore: metadata.matchScore ?? null,
      action,
      ...(reason ? { reason } : {}),
    }
    const response = await apiClient.post(`/student/recommendations/${encodeURIComponent(jobId)}/feedback`, payload)
    if (response.data && response.data.success) {
      return response.data.data
    }
    throw new Error(response.data?.message || 'Failed to submit recommendation feedback')
  },

  /**
   * Generates or retrieves a prerequisite-ordered Skill Gap & Learning Roadmap
   * for either a specific active job (`jobId`) or a target career role (`role`).
   */
  async getSkillGapAnalysis({ jobId = '', role = '', topN } = {}) {
    const params = new URLSearchParams()
    if (jobId && String(jobId).trim()) params.set('jobId', String(jobId).trim())
    if (role && String(role).trim()) params.set('role', String(role).trim())
    if (topN) params.set('topN', String(topN))

    const response = await apiClient.get(`/student/skill-gap?${params.toString()}`)
    if (response.data && response.data.success) {
      return response.data.data
    }
    throw new Error(response.data?.message || 'Failed to generate skill gap analysis')
  },

  /**
   * Updates learning progress for a skill in a persisted LearningRoadmap and optionally
   * synchronizes a completed skill into the authenticated student's verified profile.
   */
  async updateRoadmapSkillProgress(roadmapId, slug, { status, syncToProfile = false } = {}) {
    const payload = {
      ...(status ? { status } : {}),
      syncToProfile: Boolean(syncToProfile),
    }
    const response = await apiClient.patch(
      `/student/skill-gap/${encodeURIComponent(roadmapId)}/skills/${encodeURIComponent(slug)}`,
      payload
    )
    if (response.data && response.data.success) {
      return response.data.data
    }
    throw new Error(response.data?.message || 'Failed to update learning progress')
  },

  /**
   * Phase 3.4: Retrieve assessments assigned to the authenticated student
   */
  async getAssessments({ status = 'all', page = 1, limit = 20 } = {}) {
    try {
      const response = await apiClient.get('/assessments/student', {
        params: { status, page, limit },
      })
      if (response.data && response.data.success) {
        return {
          assessments: response.data.data || response.data.assessments || [],
          pagination: response.data.pagination || null,
        }
      }
      throw new Error(response.data?.message || 'Failed to load assessments')
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to load assessments'
      const error = new Error(msg)
      error.status = err.response?.status
      error.code = err.response?.data?.code
      throw error
    }
  },

  /**
   * Phase 3.4: Submit student work for an assigned assessment before dueAt
   */
  async submitAssessment(submissionId, { submissionUrl, submissionNotes = '' }) {
    try {
      const response = await apiClient.post(`/assessments/submissions/${submissionId}/submit`, {
        submissionUrl,
        submissionNotes,
      })
      if (response.data && response.data.success) {
        return response.data.data || response.data.submission
      }
      throw new Error(response.data?.message || 'Failed to submit assessment')
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to submit assessment'
      const error = new Error(msg)
      error.status = err.response?.status
      error.code = err.response?.data?.code
      throw error
    }
  },
}

