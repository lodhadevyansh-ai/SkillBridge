import { apiClient } from './apiClient'

function extractError(err, fallback) {
  const message = err?.response?.data?.message || err?.message || fallback
  const error = new Error(message)
  error.status = err?.response?.status
  error.code = err?.response?.data?.code
  error.details = err?.response?.data?.details
  return error
}

export const interviewService = {
  /**
   * POST /api/interviews — Schedule a new interview round (Recruiter)
   */
  async scheduleInterview(payload) {
    try {
      const response = await apiClient.post('/interviews', payload)
      if (response.data && response.data.success) {
        return response.data.data || response.data.interview
      }
      throw new Error(response.data?.message || 'Failed to schedule interview round')
    } catch (err) {
      throw extractError(err, 'Failed to schedule interview round')
    }
  },

  /**
   * GET /api/interviews/application/:applicationId — Fetch all interview rounds for an application
   */
  async getApplicationInterviews(applicationId) {
    try {
      const response = await apiClient.get(
        `/interviews/application/${encodeURIComponent(applicationId)}`
      )
      if (response.data && response.data.success) {
        return response.data.data || response.data.interviews || []
      }
      throw new Error(response.data?.message || 'Failed to fetch interview rounds')
    } catch (err) {
      throw extractError(err, 'Failed to fetch interview rounds')
    }
  },

  /**
   * GET /api/interviews/student — Fetch all student-safe interview rounds across applications
   */
  async getStudentInterviews() {
    try {
      const response = await apiClient.get('/interviews/student')
      if (response.data && response.data.success) {
        return response.data.data || response.data.interviews || []
      }
      throw new Error(response.data?.message || 'Failed to fetch your interviews')
    } catch (err) {
      throw extractError(err, 'Failed to fetch your interviews')
    }
  },

  /**
   * PATCH /api/interviews/:id/reschedule — Reschedule an interview round with reason
   */
  async rescheduleInterview(interviewId, payload) {
    try {
      const response = await apiClient.patch(
        `/interviews/${encodeURIComponent(interviewId)}/reschedule`,
        payload
      )
      if (response.data && response.data.success) {
        return response.data.data || response.data.interview
      }
      throw new Error(response.data?.message || 'Failed to reschedule interview')
    } catch (err) {
      throw extractError(err, 'Failed to reschedule interview')
    }
  },

  /**
   * POST /api/interviews/:id/feedback — Submit or update structured rubric evaluation (Recruiter)
   */
  async submitFeedback(interviewId, payload) {
    try {
      const response = await apiClient.post(
        `/interviews/${encodeURIComponent(interviewId)}/feedback`,
        payload
      )
      if (response.data && response.data.success) {
        return response.data.data || response.data.interview
      }
      throw new Error(response.data?.message || 'Failed to submit interview feedback')
    } catch (err) {
      throw extractError(err, 'Failed to submit interview feedback')
    }
  },

  /**
   * GET /api/interviews/:id/ics — Download RFC 5545 .ics calendar invitation
   */
  async downloadIcs(interviewId, roundNumber = 1) {
    try {
      const response = await apiClient.get(`/interviews/${encodeURIComponent(interviewId)}/ics`, {
        responseType: 'blob',
      })
      const blob =
        response.data instanceof Blob
          ? response.data
          : new Blob([response.data], { type: 'text/calendar;charset=utf-8' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `skillbridge-interview-round-${roundNumber}.ics`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      return true
    } catch (err) {
      throw extractError(err, 'Failed to download calendar invitation')
    }
  },
}
