import { jobStore } from '../db/jobStore.js'
import { studentStore } from '../db/studentStore.js'
import { StudentProfile } from '../models/StudentProfile.js'
import { Job } from '../models/Job.js'
import { isDatabaseConnected } from '../config/database.js'
import { computeMatch } from '../services/semanticMatcherService.js'
import { initializeTaxonomyCache } from '../services/skillTaxonomyService.js'
import { invalidateStudentRecommendationCache } from '../services/recommendationService.js'
import { auditLogger } from '../services/auditLogger.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const getJobs = asyncHandler(async (req, res) => {
  const studentId = req.user?.id || null
  const {
    search,
    location,
    type,
    arrangement,
    experience,
    minSalary,
    postedWithin,
    sort,
    page,
    limit,
  } = req.query

  const result = await jobStore.filterJobs({
    search: search || '',
    location: location || 'all',
    type: type || 'all',
    arrangement: arrangement || 'all',
    experience: experience || 'all',
    minSalary: minSalary ? Number(minSalary) : 0,
    postedWithin: postedWithin || 'all',
    sort: sort || 'recommended',
    page: page ? parseInt(page, 10) : 1,
    limit: limit ? parseInt(limit, 10) : 6,
    studentId: studentId || null,
  })

  return res.status(200).json({
    success: true,
    data: result,
  })
})

async function loadMatchInputs(studentId, jobId, existingJob = null) {
  await initializeTaxonomyCache()

  let jobForMatch = existingJob
  let studentProfile = null

  if (isDatabaseConnected()) {
    const [jobDoc, profileDoc] = await Promise.all([
      Job.findOne({ id: jobId }).select('+jobEmbedding').lean(),
      studentId
        ? StudentProfile.findOne({ userId: studentId }).select('+profileEmbedding').lean()
        : Promise.resolve(null),
    ])
    if (jobDoc) {
      jobForMatch = { ...(existingJob || {}), ...jobDoc }
    }
    studentProfile = profileDoc
  }

  if (!studentProfile && studentId) {
    studentProfile = await studentStore.getProfile(studentId)
  }

  return {
    studentProfile: studentProfile || {},
    jobForMatch,
  }
}

export const getJobById = asyncHandler(async (req, res) => {
  const studentId = req.user?.id || null
  const { id } = req.params

  const job = await jobStore.getJobById(id, studentId)
  if (!job) {
    throw new AppError(`Opportunity with ID '${id}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }

  // Attach hybrid semantic match analysis (never exposes raw embeddings)
  try {
    const { studentProfile, jobForMatch } = await loadMatchInputs(studentId, id, job)
    job.skillMatch = computeMatch(studentProfile, jobForMatch || job)
  } catch (e) {
    console.warn('Could not compute skill match for job:', e.message)
  }

  delete job.jobEmbedding

  return res.status(200).json({
    success: true,
    data: job,
  })
})

export const getJobSkillMatch = asyncHandler(async (req, res) => {
  const studentId = req.user?.id || null
  const { id } = req.params

  const job = await jobStore.getJobById(id, studentId)
  if (!job) {
    throw new AppError(`Opportunity with ID '${id}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }

  const { studentProfile, jobForMatch } = await loadMatchInputs(studentId, id, job)
  const skillMatch = computeMatch(studentProfile, jobForMatch || job)

  return res.status(200).json({
    success: true,
    data: skillMatch,
  })
})

export const toggleSaveJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const studentId = req.user.id
  const { id: jobId } = req.params

  if (!jobId) {
    throw new AppError('Job ID is required.', 400, 'BAD_REQUEST')
  }

  const result = await studentStore.toggleSaveJob(studentId, jobId)
  invalidateStudentRecommendationCache(studentId)
  return res.status(200).json({
    success: true,
    data: result,
    message: result.isSaved ? 'Opportunity saved to your bookmarks' : 'Opportunity removed from bookmarks',
  })
})

export const applyToJob = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required to apply.', 401, 'UNAUTHORIZED')
  }
  const studentId = req.user.id
  const { id: jobId } = req.params
  const { resumeName, coverLetter, portfolioUrl, phone } = req.body

  const job = await jobStore.getJobById(jobId, studentId)
  if (!job) {
    throw new AppError(`Opportunity with ID '${jobId}' does not exist.`, 404, 'RESOURCE_NOT_FOUND')
  }

  if (job.isArchived || job.deletedAt || (job.status || '').toLowerCase() === 'closed') {
    throw new AppError(
      `This opportunity ('${job.title}') is archived or closed and is no longer accepting applications.`,
      400,
      'JOB_NOT_ACCEPTING_APPLICATIONS'
    )
  }

  if (!resumeName || typeof resumeName !== 'string' || !resumeName.trim()) {
    throw new AppError(
      'A valid resume selection or upload is required to submit an application.',
      400,
      'VALIDATION_ERROR'
    )
  }

  if (await studentStore.hasApplied(studentId, jobId)) {
    throw new AppError(
      `You have already applied for ${job.title} at ${job.company}. You can view the real-time status in My Applications.`,
      409,
      'ALREADY_APPLIED'
    )
  }

  const application = await studentStore.applyToJob(studentId, job, {
    resumeName: resumeName.trim(),
    coverLetter: coverLetter ? coverLetter.trim() : null,
    portfolioUrl: portfolioUrl ? portfolioUrl.trim() : null,
    phone: phone ? phone.trim() : null,
  })
  invalidateStudentRecommendationCache(studentId)

  auditLogger.log({
    actorId: studentId,
    actorRole: req.user.role,
    action: 'APPLICATION_SUBMITTED',
    targetType: 'job',
    targetId: jobId,
    ipAddress: req.ip,
    metadata: { company: job.company, title: job.title },
  })

  return res.status(201).json({
    success: true,
    message: `Your application for ${job.title} at ${job.company} has been successfully submitted!`,
    data: application,
  })
})

export const getApplicationStatus = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const studentId = req.user.id
  const { id: jobId } = req.params

  const [hasApplied, applications] = await Promise.all([
    studentStore.hasApplied(studentId, jobId),
    studentStore.getApplications(studentId),
  ])
  const application = applications.find((a) => a.jobId === jobId) || null

  return res.status(200).json({
    success: true,
    data: {
      hasApplied,
      application,
    },
  })
})
