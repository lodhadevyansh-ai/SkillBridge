import { studentStore } from '../db/studentStore.js'
import { recruiterStore } from '../db/recruiterStore.js'
import { cloudinaryService } from '../services/cloudinaryService.js'
import { scheduleStudentEmbeddingRefresh } from '../services/embeddingService.js'
import {
  generateRecommendations,
  recordRecommendationFeedback,
  invalidateStudentRecommendationCache,
} from '../services/recommendationService.js'
import {
  generateSkillGapRoadmap,
  updateRoadmapSkillProgress,
  SUPPORTED_TARGET_ROLES,
} from '../services/skillGapService.js'
import {
  orchestrateResumeParse,
  getParseJobForUser,
  applyVerifiedParseJob,
} from '../services/resumeParserService.js'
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
  invalidateStudentRecommendationCache(req.user.id)
  scheduleStudentEmbeddingRefresh(req.user.id, updates)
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

export const triggerResumeParse = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { id: resumeId } = req.params
  if (!resumeId || resumeId.length > 120) {
    throw new AppError('Valid resume ID is required.', 400, 'BAD_REQUEST')
  }

  const resumes = await studentStore.getResumes(req.user.id)
  const targetResume = resumes.find((r) => r.id === resumeId)
  if (!targetResume) {
    throw new AppError(
      'Resume not found or you do not have permission to parse it.',
      404,
      'RESUME_NOT_FOUND'
    )
  }

  const parseJob = await orchestrateResumeParse({
    userId: req.user.id,
    resume: targetResume,
  })

  return res.status(200).json({
    success: true,
    data: {
      parseJobId: parseJob.id,
      resumeId: parseJob.resumeId,
      status: parseJob.status,
      extractedData: parseJob.status === 'parsed' ? parseJob.extractedData : null,
      confidenceScores: parseJob.confidenceScores,
      warnings: parseJob.warnings || [],
      errorMessage: parseJob.errorMessage || null,
      createdAt: parseJob.createdAt,
    },
    message:
      parseJob.status === 'parsed'
        ? 'Resume parsed successfully. Please review and approve before updating your profile.'
        : parseJob.errorMessage || 'Resume parsing could not extract sufficient text.',
  })
})

export const getResumeParseResult = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { jobId } = req.params
  if (!jobId || jobId.length > 120) {
    throw new AppError('Valid parse job ID is required.', 400, 'BAD_REQUEST')
  }

  const parseJob = await getParseJobForUser(req.user.id, jobId)
  if (!parseJob) {
    throw new AppError('Resume parse job not found.', 404, 'PARSE_JOB_NOT_FOUND')
  }

  return res.status(200).json({
    success: true,
    data: {
      parseJobId: parseJob.id,
      resumeId: parseJob.resumeId,
      status: parseJob.status,
      extractedData:
        parseJob.status === 'parsed' || parseJob.status === 'verified'
          ? parseJob.extractedData
          : null,
      confidenceScores: parseJob.confidenceScores,
      warnings: parseJob.warnings || [],
      errorMessage: parseJob.errorMessage || null,
      verifiedAt: parseJob.verifiedAt || null,
      createdAt: parseJob.createdAt,
      updatedAt: parseJob.updatedAt,
    },
  })
})

export const applyResumeParseResult = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const { jobId } = req.params
  if (!jobId || jobId.length > 120) {
    throw new AppError('Valid parse job ID is required.', 400, 'BAD_REQUEST')
  }

  const result = await applyVerifiedParseJob({
    userId: req.user.id,
    parseJobId: jobId,
    approvedPayload: req.body,
  })
  scheduleStudentEmbeddingRefresh(req.user.id)

  return res.status(200).json({
    success: true,
    data: {
      profile: result.profile,
      parseJobId: result.parseJob.id,
      status: result.parseJob.status,
      verifiedAt: result.parseJob.verifiedAt,
    },
    message: 'Approved resume information has been merged into your profile.',
  })
})

export const verifyProfileSkills = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const { action, skillIds, canonicalNames } = req.body
  const updatedProfile = await studentStore.verifyProfileSkills(req.user.id, {
    action,
    skillIds,
    canonicalNames,
  })
  invalidateStudentRecommendationCache(req.user.id)
  scheduleStudentEmbeddingRefresh(req.user.id, { skills: true })

  return res.status(200).json({
    success: true,
    data: {
      profile: updatedProfile,
      normalizedSkills: updatedProfile.normalizedSkills,
      skills: updatedProfile.skills,
      primaryDomain: updatedProfile.primaryDomain,
      totalExperienceMonths: updatedProfile.totalExperienceMonths,
      profileStrength: updatedProfile.profileStrength,
      completeness: updatedProfile.completeness,
    },
    message:
      action === 'verify'
        ? 'Skill verification status updated successfully.'
        : 'Selected extracted skill(s) removed from your profile.',
  })
})

/**
 * GET /api/student/recommendations
 * Return personalized, ranked active job recommendations for the authenticated student.
 */
export const getRecommendations = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const {
    page = 1,
    limit = 10,
    type = 'all',
    arrangement = 'all',
    location = 'all',
    search = '',
  } = req.query

  const result = await generateRecommendations(req.user.id, {
    page,
    limit,
    type,
    arrangement,
    location,
    search,
  })

  return res.status(200).json({
    success: true,
    data: result,
  })
})

/**
 * POST /api/student/recommendations/:jobId/feedback
 * Record validated behavioral feedback (click, save, apply, dismiss) tied to a server impression.
 */
export const submitRecommendationFeedback = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const { jobId } = req.params
  if (!jobId || jobId.length > 120) {
    throw new AppError('Valid jobId is required.', 400, 'BAD_REQUEST')
  }

  const { impressionId, rankPosition, matchScore, action, reason } = req.body
  const feedback = await recordRecommendationFeedback({
    userId: req.user.id,
    jobId,
    impressionId,
    rankPosition,
    matchScore,
    action,
    reason,
  })

  return res.status(201).json({
    success: true,
    message: `Recommendation ${action} feedback recorded.`,
    data: feedback,
  })
})

/**
 * GET /api/student/skill-gap?jobId=&role=
 * Generate (or update preserving progress) a prerequisite-ordered Skill Gap & Learning Roadmap.
 */
export const getSkillGapAnalysis = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const jobId = typeof req.query.jobId === 'string' ? req.query.jobId.trim() : null
  const role = typeof req.query.role === 'string' ? req.query.role.trim() : null
  const topN = req.query.topN ? Number.parseInt(req.query.topN, 10) : undefined

  const roadmap = await generateSkillGapRoadmap(req.user.id, { jobId, role, topN })

  return res.status(200).json({
    success: true,
    data: {
      roadmap,
      supportedRoles: SUPPORTED_TARGET_ROLES.map((r) => r.name),
    },
  })
})

/**
 * PATCH /api/student/skill-gap/:roadmapId/skills/:slug
 * Update learning progress for a skill on an owned roadmap and optionally sync completed skill to profile.
 */
export const updateSkillGapProgress = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const { roadmapId, slug } = req.params
  const { status, syncToProfile = false } = req.body

  const result = await updateRoadmapSkillProgress({
    userId: req.user.id,
    roadmapId,
    skillSlug: slug,
    status,
    syncToProfile,
  })

  return res.status(200).json({
    success: true,
    message: result.profileSynced
      ? 'Learning progress updated and skill synchronized to your verified profile.'
      : 'Learning progress updated successfully.',
    data: result,
  })
})
