import { studentStore } from '../db/studentStore.js'
import { recruiterStore } from '../db/recruiterStore.js'
import { cloudinaryService } from '../services/cloudinaryService.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const getStudentDashboard = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const studentId = req.user.id
  const studentName = req.user.fullName || 'Student'
  const firstName = studentName.split(' ')[0]

  const hour = new Date().getHours()
  let timeOfDay = 'morning'
  let greetingEmoji = '☼'
  if (hour >= 12 && hour < 17) {
    timeOfDay = 'afternoon'
    greetingEmoji = '☀'
  } else if (hour >= 17) {
    timeOfDay = 'evening'
    greetingEmoji = '☽'
  }

  const greeting = `Good ${timeOfDay}, ${firstName} ${greetingEmoji}`
  const dashboardData = await studentStore.getStudentDashboard(studentId)

  return res.status(200).json({
    success: true,
    data: {
      greeting,
      subGreeting: "A little progress every day adds up. Here's where you stand.",
      user: {
        id: studentId,
        name: studentName,
        firstName,
        email: req.user.email,
        role: req.user.role,
      },
      ...dashboardData,
    },
  })
})

export const getStudentDashboardStats = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const stats = await studentStore.getStudentDashboardStats(req.user.id)
  return res.status(200).json({
    success: true,
    data: stats,
  })
})

export const toggleSaveJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { id: jobId } = req.params
  if (!jobId) {
    throw new AppError('Job ID is required.', 400, 'BAD_REQUEST')
  }

  const result = await studentStore.toggleSaveJob(req.user.id, jobId)
  return res.status(200).json({
    success: true,
    data: result,
    message: result.isSaved ? 'Job saved to your bookmarks' : 'Job removed from bookmarks',
  })
})

export const getStudentApplications = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const applications = await studentStore.getApplications(req.user.id)
  return res.status(200).json({
    success: true,
    data: applications,
  })
})

export const getSavedJobs = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { search = '', type = 'all', sort = 'recent' } = req.query
  const result = await studentStore.getSavedJobs(req.user.id, { search, type, sort })
  return res.status(200).json({
    success: true,
    data: result,
  })
})

export const removeSavedJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const result = await studentStore.removeSavedJob(req.user.id, req.params.id)
  return res.status(200).json({
    success: true,
    data: result,
    message: 'Job removed from your saved list',
  })
})

export const getProfile = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const profile = await studentStore.getProfile(req.user.id)
  return res.status(200).json({
    success: true,
    data: profile,
  })
})

export const updateProfile = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const updates = req.body || {}
  if (updates.fullName !== undefined && !updates.fullName.trim()) {
    throw new AppError('Full name cannot be empty.', 400, 'VALIDATION_ERROR')
  }

  const updated = await studentStore.updateProfile(req.user.id, updates)
  return res.status(200).json({
    success: true,
    data: updated,
    message: 'Profile updated successfully',
  })
})

export const getResumes = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const resumes = await studentStore.getResumes(req.user.id)
  return res.status(200).json({
    success: true,
    data: resumes,
  })
})

export const uploadResume = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  if (!req.verifiedFile || !req.verifiedFile.buffer) {
    throw new AppError(
      'Resume file is required. Please upload a valid PDF or DOCX file.',
      400,
      'MISSING_FILE'
    )
  }

  const studentId = req.user.id
  const { buffer, safeName, originalName, mime, size } = req.verifiedFile
  const isDefault = req.body?.isDefault === true || req.body?.isDefault === 'true'

  const kb = Math.max(1, Math.round(size / 1024))
  const fileSizeFormatted = kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`
  const timestamp = Date.now()
  const publicId = `resumes/${studentId}/${timestamp}_${safeName}`

  // Upload real binary buffer to Cloudinary as a private authenticated raw asset
  const cloudUpload = await cloudinaryService.uploadBuffer(buffer, {
    folder: `resumes/${studentId}`,
    publicId,
    resourceType: 'raw',
  })

  // Store private publicId & metadata only (never expose or fabricate a public URL)
  const newResume = await studentStore.addResume(studentId, {
    name: safeName,
    originalName,
    fileSize: size,
    fileSizeFormatted,
    fileType: mime,
    url: '', // Private authenticated asset — access exclusively via GET /api/student/resumes/:id/access
    publicId: cloudUpload.publicId,
    isDefault,
  })

  return res.status(201).json({
    success: true,
    data: newResume,
    message: 'Resume uploaded securely to private cloud storage.',
  })
})

export const deleteResume = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { id: resumeId } = req.params
  if (!resumeId) {
    throw new AppError('Resume ID is required', 400, 'BAD_REQUEST')
  }

  const existingResumes = await studentStore.getResumes(req.user.id)
  const target = existingResumes.find((r) => r.id === resumeId)
  const result = await studentStore.deleteResume(req.user.id, resumeId)

  if (target?.publicId) {
    await cloudinaryService.deleteFile(target.publicId, 'raw').catch((err) => {
      console.warn('[StudentController] Cloudinary delete warning:', err.message)
    })
  }

  return res.status(200).json({
    success: true,
    data: result,
    message: 'Resume deleted successfully',
  })
})

export const setDefaultResume = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { id: resumeId } = req.params
  if (!resumeId) {
    throw new AppError('Resume ID is required', 400, 'BAD_REQUEST')
  }

  const resume = await studentStore.setDefaultResume(req.user.id, resumeId)
  return res.status(200).json({
    success: true,
    data: resume,
    message: `"${resume.name}" set as default resume`,
  })
})

export const getResumeAccess = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { id: resumeId } = req.params
  const callerId = req.user.id
  const callerRole = req.user.role

  if (callerRole === 'student') {
    const resumes = await studentStore.getResumes(callerId)
    const found = resumes.find((r) => r.id === resumeId || r.name === resumeId)
    if (!found) {
      throw new AppError(
        'Access denied: You do not have permission to view or download this resume.',
        403,
        'FORBIDDEN'
      )
    }

    const signed = cloudinaryService.generateSignedDownloadUrl(
      found.publicId || `resumes/${callerId}/${found.name}`,
      300,
      'raw'
    )

    return res.status(200).json({
      success: true,
      data: {
        url: signed.url,
        expiresAt: signed.expiresAt,
        expiresInSec: signed.expiresInSec,
        name: found.name,
        authorizedRole: 'student_owner',
      },
    })
  }

  if (callerRole === 'recruiter') {
    const applications = await recruiterStore.getRecruiterApplications(callerId)
    const hasApplication = applications.some(
      (app) => app.resumeName === resumeId || app.resumeUrl?.includes(resumeId)
    )
    if (!hasApplication) {
      throw new AppError(
        'Access denied: Candidate has not applied to any job listing managed by your organization.',
        403,
        'FORBIDDEN'
      )
    }
    return res.status(200).json({
      success: true,
      data: {
        resumeId,
        authorizedRole: 'recruiter_verified',
      },
    })
  }

  if (callerRole === 'admin') {
    return res.status(200).json({
      success: true,
      data: {
        resumeId,
        authorizedRole: 'admin',
      },
    })
  }

  throw new AppError('Access denied: Insufficient privileges.', 403, 'FORBIDDEN')
})
