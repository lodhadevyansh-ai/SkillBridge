import { apiClient } from './apiClient'

export const authService = {
  async register(data) {
    const response = await apiClient.post('/auth/register', data)
    return response.data
  },

  async login(credentials) {
    const response = await apiClient.post('/auth/login', credentials)
    return response.data
  },

  async refresh() {
    const response = await apiClient.post('/auth/refresh')
    return response.data
  },

  async getCurrentUser() {
    const response = await apiClient.get('/auth/me')
    return response.data
  },

  async logout() {
    try {
      const response = await apiClient.post('/auth/logout')
      return response.data
    } catch {
      return { success: true }
    }
  },

  async logoutAll() {
    const response = await apiClient.post('/auth/logout-all')
    return response.data
  },

  async forgotPassword(email) {
    const response = await apiClient.post('/auth/forgot-password', { email })
    return response.data
  },

  async resetPassword({ token, password, confirmPassword }) {
    const response = await apiClient.post('/auth/reset-password', {
      token,
      password,
      confirmPassword,
    })
    return response.data
  },

  async verifyEmail(token) {
    const response = await apiClient.post('/auth/verify-email', { token })
    return response.data
  },

  async resendVerification() {
    const response = await apiClient.post('/auth/resend-verification')
    return response.data
  },

  async getSessions() {
    const response = await apiClient.get('/auth/sessions')
    return response.data?.data || []
  },

  async revokeSession(sessionId) {
    const response = await apiClient.delete(`/auth/sessions/${sessionId}`)
    return response.data
  },

  async revokeOtherSessions() {
    const response = await apiClient.delete('/auth/sessions')
    return response.data
  },

  async deleteAccount(payload) {
    const response = await apiClient.delete('/auth/account', {
      data: payload,
    })
    return response.data
  },
}
