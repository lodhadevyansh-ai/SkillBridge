import { apiClient } from './apiClient'

export const profileService = {
  /**
   * Fetches saved jobs with query parameters (search, tab type, sort)
   */
  async getSavedJobs({ search = '', type = 'all', sort = 'recent' } = {}) {
    try {
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (type && type !== 'all') params.set('type', type)
      if (sort && sort !== 'recent') params.set('sort', sort)

      const response = await apiClient.get(`/student/saved-jobs?${params.toString()}`)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to fetch saved opportunities')
    } catch (err) {
      console.error('Error fetching saved jobs:', err)
      throw err
    }
  },

  /**
   * Removes a job from saved jobs
   */
  async removeSavedJob(jobId) {
    try {
      const response = await apiClient.delete(`/student/saved-jobs/${jobId}`)
      return response.data
    } catch (err) {
      console.error('Error removing saved job:', err)
      throw err
    }
  },

  /**
   * Toggles save state for a job
   */
  async toggleSaveJob(jobId) {
    try {
      const response = await apiClient.post(`/student/jobs/${jobId}/save`)
      return response.data
    } catch (err) {
      console.error('Error toggling save job:', err)
      throw err
    }
  },

  /**
   * Fetches the complete student profile
   */
  async getProfile() {
    try {
      const response = await apiClient.get('/student/profile')
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to fetch student profile')
    } catch (err) {
      console.error('Error fetching student profile:', err)
      throw err
    }
  },

  /**
   * Updates student profile fields
   */
  async updateProfile(updates) {
    try {
      const response = await apiClient.put('/student/profile', updates)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to update profile')
    } catch (err) {
      console.error('Error updating profile:', err)
      throw err
    }
  },

  /**
   * Fetches uploaded resumes
   */
  async getResumes() {
    try {
      const response = await apiClient.get('/student/resumes')
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to fetch resumes')
    } catch (err) {
      console.error('Error fetching resumes:', err)
      throw err
    }
  },

  /**
   * Uploads a real binary resume file (PDF or DOCX) via multipart/form-data.
   * Never sets Content-Type manually so browser/Axios generates the multipart boundary.
   */
  async uploadResume(fileOrPayload, options = {}) {
    try {
      const formData = new FormData()
      const file = fileOrPayload instanceof File || fileOrPayload instanceof Blob
        ? fileOrPayload
        : fileOrPayload?.file

      if (!file) {
        throw new Error('Please select a valid PDF or DOCX file to upload.')
      }

      formData.append('resume', file, file.name || fileOrPayload?.name || 'resume.pdf')
      const isDefault =
        options.isDefault !== undefined ? options.isDefault : Boolean(fileOrPayload?.isDefault)
      if (isDefault) {
        formData.append('isDefault', 'true')
      }

      const response = await apiClient.post('/student/resumes', formData)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to upload resume')
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Resume upload failed'
      const error = new Error(message)
      error.status = err.response?.status
      throw error
    }
  },

  /**
   * Requests a short-lived signed download URL for a private authenticated resume.
   */
  async getResumeAccessUrl(resumeId) {
    const response = await apiClient.get(`/student/resumes/${resumeId}/access`)
    if (response.data && response.data.success) {
      return response.data.data
    }
    throw new Error(response.data?.message || 'Unable to access resume file')
  },

  /**
   * Deletes an uploaded resume
   */
  async deleteResume(resumeId) {
    try {
      const response = await apiClient.delete(`/student/resumes/${resumeId}`)
      return response.data
    } catch (err) {
      console.error('Error deleting resume:', err)
      throw err
    }
  },

  /**
   * Sets a resume as the default
   */
  async setDefaultResume(resumeId) {
    try {
      const response = await apiClient.patch(`/student/resumes/${resumeId}/default`)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to set default resume')
    } catch (err) {
      console.error('Error setting default resume:', err)
      throw err
    }
  },

  /**
   * Triggers AI-powered extraction and structured parsing of an uploaded resume.
   */
  async triggerResumeParse(resumeId) {
    try {
      const response = await apiClient.post(`/student/resumes/${resumeId}/parse`)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to parse resume')
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Resume parsing failed'
      const error = new Error(message)
      error.status = err.response?.status
      error.code = err.response?.data?.code
      throw error
    }
  },

  /**
   * Retrieves parsing status, extracted structured data, and confidence scores for a parse job.
   */
  async getParseResult(parseJobId) {
    try {
      const response = await apiClient.get(`/student/resumes/parse-jobs/${parseJobId}`)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to retrieve parse result')
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Unable to fetch parse result'
      const error = new Error(message)
      error.status = err.response?.status
      throw error
    }
  },

  /**
   * Merges student-approved extracted resume sections into StudentProfile.
   */
  async applyParsedProfile(parseJobId, approvedPayload) {
    try {
      const response = await apiClient.post(
        `/student/resumes/parse-jobs/${parseJobId}/apply`,
        approvedPayload
      )
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to apply parsed resume data')
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Failed to apply parsed data'
      const error = new Error(message)
      error.status = err.response?.status
      throw error
    }
  },

  /**
   * Verifies or rejects extracted skills on the student's profile.
   */
  async verifyProfileSkills(payload) {
    try {
      const response = await apiClient.patch('/student/profile/skills/verify', payload)
      if (response.data && response.data.success) {
        return response.data.data
      }
      throw new Error(response.data?.message || 'Failed to update skill verification')
    } catch (err) {
      const message =
        err.response?.data?.message || err.message || 'Failed to update skill verification'
      const error = new Error(message)
      error.status = err.response?.status
      throw error
    }
  },
}

