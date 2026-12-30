import { apiClient } from './apiClient'

export const skillService = {
  /**
   * Search active canonical skills & aliases (used by SkillAutocompleteInput).
   */
  async searchSkills({ q = '', category = '', page = 1, limit = 12, signal } = {}) {
    const params = new URLSearchParams()
    if (q && q.trim()) params.set('q', q.trim())
    if (category && category !== 'all') params.set('category', category)
    if (page) params.set('page', String(page))
    if (limit) params.set('limit', String(limit))

    const response = await apiClient.get(`/skills/search?${params.toString()}`, { signal })
    if (response.data && response.data.success) {
      return {
        skills: response.data.data || [],
        pagination: response.data.pagination || { page: 1, limit, total: 0, totalPages: 1 },
      }
    }
    throw new Error(response.data?.message || 'Failed to search skills')
  },

  /**
   * Admin: List paginated taxonomy skills (active & inactive).
   */
  async getAdminSkills({ q = '', category = 'all', status = 'all', page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams()
    if (q && q.trim()) params.set('q', q.trim())
    if (category && category !== 'all') params.set('category', category)
    if (status && status !== 'all') params.set('status', status)
    params.set('page', String(page))
    params.set('limit', String(limit))

    const response = await apiClient.get(`/admin/skills?${params.toString()}`)
    if (response.data && response.data.success) {
      return {
        skills: response.data.data || [],
        categories: response.data.categories || [],
        pagination: response.data.pagination || { page: 1, limit, total: 0, totalPages: 1 },
      }
    }
    throw new Error(response.data?.message || 'Failed to fetch taxonomy skills')
  },

  /**
   * Admin: Create a new canonical skill.
   */
  async createSkill(payload) {
    try {
      const response = await apiClient.post('/admin/skills', payload)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to create skill')
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to create skill'
      const error = new Error(msg)
      error.status = err.response?.status
      error.code = err.response?.data?.code
      throw error
    }
  },

  /**
   * Admin: Update an existing canonical skill.
   */
  async updateSkill(idOrSlug, payload) {
    try {
      const response = await apiClient.put(`/admin/skills/${encodeURIComponent(idOrSlug)}`, payload)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to update skill')
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to update skill'
      const error = new Error(msg)
      error.status = err.response?.status
      error.code = err.response?.data?.code
      throw error
    }
  },

  /**
   * Admin: Explicitly merge a duplicate skill into an active canonical skill.
   */
  async mergeSkills({ sourceSkillId, targetSkillId }) {
    try {
      const response = await apiClient.post('/admin/skills/merge', {
        sourceSkillId,
        targetSkillId,
      })
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to merge skills')
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to merge skills'
      const error = new Error(msg)
      error.status = err.response?.status
      error.code = err.response?.data?.code
      throw error
    }
  },
}
