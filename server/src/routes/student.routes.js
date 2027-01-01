import express from 'express'
import rateLimit from 'express-rate-limit'
import {
  getStudentDashboard,
  getStudentDashboardStats,
  toggleSaveJob,
  getStudentApplications,
  getSavedJobs,
  removeSavedJob,
  getProfile,
  updateProfile,
  getResumes,
  uploadResume,
  deleteResume,
  setDefaultResume,
  getResumeAccess,
  triggerResumeParse,
  getResumeParseResult,
  applyResumeParseResult,
  verifyProfileSkills,
  getRecommendations,
  submitRecommendationFeedback,
  getSkillGapAnalysis,
  updateSkillGapProgress,
} from '../controllers/student.controller.js'
import { getStudentAnalytics } from '../controllers/analytics.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import { resumeUploadMiddleware } from '../middleware/upload.middleware.js'
import {
  updateProfileSchema,
  verifySkillsSchema,
  recommendationFeedbackSchema,
  updateRoadmapSkillSchema,
} from '../validators/student.validator.js'
import { applyParsedProfileSchema } from '../validators/resumeParse.validator.js'

const router = express.Router()

const resumeUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  validate: {
    trustProxy: false,
    xForwardedForHeader: false,
  },
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many resume uploads. Please wait a few minutes and try again.',
  },
})

const resumeParseLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: {
    trustProxy: false,
    xForwardedForHeader: false,
  },
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many resume parse requests. Please wait a few minutes and try again.',
  },
})

/**
 * @openapi
 * /api/student/dashboard:
 *   get:
 *     operationId: getStudentDashboard
 *     tags: [Students]
 *     summary: Retrieve complete student dashboard payload
 *     description: Returns aggregated dashboard statistics, recent applications, saved jobs, and profile completion insights for the authenticated student.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Student dashboard retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { type: object, additionalProperties: true }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
// All routes require authenticated student role
router.get('/dashboard', authenticateToken, requireRole('student'), getStudentDashboard)

/**
 * @openapi
 * /api/student/dashboard/stats:
 *   get:
 *     operationId: getStudentDashboardStats
 *     tags: [Students]
 *     summary: Retrieve student dashboard KPI statistics
 *     description: Returns application counts, interview counts, saved job counts, and profile strength metrics for the authenticated student.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Student stats retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 stats: { type: object, additionalProperties: true }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/dashboard/stats', authenticateToken, requireRole('student'), getStudentDashboardStats)

/**
 * @openapi
 * /api/student/analytics:
 *   get:
 *     operationId: getStudentAnalytics
 *     tags: [Students]
 *     summary: Retrieve student career analytics
 *     description: Returns application funnel breakdown, match-score trends, and profile readiness metrics for the authenticated student.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Student analytics retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 analytics: { type: object, additionalProperties: true }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/analytics', authenticateToken, requireRole('student'), getStudentAnalytics)

/**
 * @openapi
 * /api/student/jobs/{id}/save:
 *   post:
 *     operationId: studentToggleSaveJob
 *     tags: [Students]
 *     summary: Toggle bookmark on a job posting
 *     description: Adds or removes the specified job ID from the authenticated student's saved jobs list.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Bookmark toggled.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 saved: { type: boolean }
 *                 message: { type: string }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.post('/jobs/:id/save', authenticateToken, requireRole('student'), toggleSaveJob)

/**
 * @openapi
 * /api/student/saved-jobs:
 *   get:
 *     operationId: getStudentSavedJobs
 *     tags: [Students]
 *     summary: List bookmarked jobs for the authenticated student
 *     description: Returns full job cards for all jobs saved by the authenticated student.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Saved jobs retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 savedJobs:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Job' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/saved-jobs', authenticateToken, requireRole('student'), getSavedJobs)

/**
 * @openapi
 * /api/student/saved-jobs/{id}:
 *   delete:
 *     operationId: removeStudentSavedJob
 *     tags: [Students]
 *     summary: Remove a job from student's saved bookmarks
 *     description: Removes the given job ID from the authenticated student's saved jobs list.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Saved job removed.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.delete('/saved-jobs/:id', authenticateToken, requireRole('student'), removeSavedJob)

/**
 * @openapi
 * /api/student/applications:
 *   get:
 *     operationId: getStudentApplicationHistory
 *     tags: [Students, Applications]
 *     summary: Retrieve authenticated student's application history
 *     description: Returns all job applications submitted by the authenticated student ordered by `appliedAt` descending.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Application history retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 applications:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Application' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/applications', authenticateToken, requireRole('student'), getStudentApplications)

/**
 * @openapi
 * /api/student/profile:
 *   get:
 *     operationId: getStudentProfile
 *     tags: [Students]
 *     summary: Retrieve authenticated student's profile
 *     description: Returns the complete student profile including skills, education, experience, projects, and stored resume metadata.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Student profile retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 profile: { $ref: '#/components/schemas/StudentProfile' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *   put:
 *     operationId: updateStudentProfile
 *     tags: [Students]
 *     summary: Update authenticated student's profile
 *     description: Validates and persists profile changes (headline, bio, skills, education, experience, projects, links) and recalculates profile strength.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateStudentProfileRequest'
 *     responses:
 *       '200':
 *         description: Student profile updated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 profile: { $ref: '#/components/schemas/StudentProfile' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
// Profile endpoints
router.get('/profile', authenticateToken, requireRole('student'), getProfile)
router.put('/profile', authenticateToken, requireRole('student'), validateBody(updateProfileSchema), updateProfile)

/**
 * @openapi
 * /api/student/profile/skills/verify:
 *   patch:
 *     operationId: verifyStudentProfileSkills
 *     tags: [Students]
 *     summary: Verify or reject extracted skills on the authenticated student's profile
 *     description: Allows a student to verify unverified parsed/project skills or reject incorrect extracted skills. Preserves manually verified skills, rejects unknown fields, and recalculates primaryDomain, profileStrength, and completeness suggestions.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VerifySkillsRequest'
 *     responses:
 *       '200':
 *         description: Skill verification updated and profile intelligence recalculated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     profile: { $ref: '#/components/schemas/StudentProfile' }
 *                     normalizedSkills:
 *                       type: array
 *                       items: { $ref: '#/components/schemas/NormalizedSkill' }
 *                     primaryDomain: { type: string }
 *                     totalExperienceMonths: { type: integer }
 *                     profileStrength: { type: integer }
 *                     completeness: { $ref: '#/components/schemas/ProfileCompleteness' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch(
  '/profile/skills/verify',
  authenticateToken,
  requireRole('student'),
  validateBody(verifySkillsSchema),
  verifyProfileSkills
)

/**
 * @openapi
 * /api/student/resumes:
 *   get:
 *     operationId: listStudentResumes
 *     tags: [Resumes, Students]
 *     summary: List uploaded resumes for the authenticated student
 *     description: Returns stored private resume metadata (public unsigned URLs are never exposed).
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Resumes list retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 resumes:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/ResumeMetadata' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *   post:
 *     operationId: uploadStudentResume
 *     tags: [Resumes, Students]
 *     summary: Upload a binary PDF or DOCX resume (max 5 MB)
 *     description: Accepts `multipart/form-data` with field `resume` (or `file`). Performs server-side binary magic-byte inspection via `file-type` and DOCX structural validation, rejects disguised executables/corrupted files and files over 5 MB, and uploads private authenticated raw assets to Cloudinary. Rate limited to 25 uploads / 15 min.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [resume]
 *             properties:
 *               resume:
 *                 type: string
 *                 format: binary
 *                 description: PDF or DOCX resume file (maximum 5 MB).
 *               isDefault:
 *                 type: boolean
 *                 description: Whether to mark the uploaded resume as default.
 *     responses:
 *       '201':
 *         description: Resume uploaded and validated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 resume: { $ref: '#/components/schemas/ResumeMetadata' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
// Resumes endpoints
router.get('/resumes', authenticateToken, requireRole('student'), getResumes)
router.post(
  '/resumes',
  authenticateToken,
  requireRole('student'),
  resumeUploadLimiter,
  resumeUploadMiddleware,
  uploadResume
)

/**
 * @openapi
 * /api/student/resumes/parse-jobs/{jobId}:
 *   get:
 *     operationId: getResumeParseJob
 *     tags: [Resumes, Students]
 *     summary: Retrieve resume parse job status and extracted structured data
 *     description: Returns parsing status, Zod-validated extracted resume sections, section confidence scores (0..1), and warnings for a parse job owned by the authenticated student. Returns uniform 404 if not found or owned by another user.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: path
 *         name: jobId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Parse job retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/ResumeParseJob' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/resumes/parse-jobs/:jobId', authenticateToken, requireRole('student'), getResumeParseResult)

/**
 * @openapi
 * /api/student/resumes/parse-jobs/{jobId}/apply:
 *   post:
 *     operationId: applyResumeParseJob
 *     tags: [Resumes, Students]
 *     summary: Apply human-approved extracted resume data to StudentProfile
 *     description: Merges only student-selected sections from a `parsed` job into `StudentProfile` without overwriting unapproved fields or creating duplicates, recalculates profile strength, and atomically marks the parse job `verified`. Rejects already-verified jobs with 409.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: jobId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ApplyParsedProfileRequest'
 *     responses:
 *       '200':
 *         description: Approved resume fields merged into StudentProfile.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     profile: { $ref: '#/components/schemas/StudentProfile' }
 *                     parseJobId: { type: string }
 *                     status: { type: string, enum: [verified] }
 *                     verifiedAt: { type: string, format: date-time }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *       '409':
 *         $ref: '#/components/responses/Conflict'
 */
router.post(
  '/resumes/parse-jobs/:jobId/apply',
  authenticateToken,
  requireRole('student'),
  validateBody(applyParsedProfileSchema),
  applyResumeParseResult
)

/**
 * @openapi
 * /api/student/resumes/{id}/parse:
 *   post:
 *     operationId: triggerStudentResumeParse
 *     tags: [Resumes, Students]
 *     summary: Trigger AI-powered extraction and structured parsing of an uploaded resume
 *     description: Securely retrieves the private PDF/DOCX bytes owned by the authenticated student, extracts clean UTF-8 text, validates structured AI output with Zod, and persists a `ResumeParseJob`. Never modifies `StudentProfile` automatically.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Resume parse job created and processed.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data: { $ref: '#/components/schemas/ResumeParseJob' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 *       '502':
 *         $ref: '#/components/responses/InternalServerError'
 */
router.post(
  '/resumes/:id/parse',
  authenticateToken,
  requireRole('student'),
  resumeParseLimiter,
  triggerResumeParse
)

/**
 * @openapi
 * /api/student/resumes/{id}:
 *   delete:
 *     operationId: deleteStudentResume
 *     tags: [Resumes, Students]
 *     summary: Delete an owned resume
 *     description: Deletes the specified resume owned by the authenticated student from metadata storage and private asset storage.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Resume deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.delete('/resumes/:id', authenticateToken, requireRole('student'), deleteResume)

/**
 * @openapi
 * /api/student/resumes/{id}/default:
 *   patch:
 *     operationId: setDefaultStudentResume
 *     tags: [Resumes, Students]
 *     summary: Set an owned resume as the default resume
 *     description: Marks the specified resume as the authenticated student's default resume for job applications.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Default resume updated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 resumes:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/ResumeMetadata' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/resumes/:id/default', authenticateToken, requireRole('student'), setDefaultResume)

/**
 * @openapi
 * /api/student/resumes/{id}/access:
 *   get:
 *     operationId: getSignedResumeAccessUrl
 *     tags: [Resumes]
 *     summary: Generate a time-limited signed download URL for a private resume
 *     description: Verifies ownership/authorization (accessible only to the student owner, a recruiter with an application from that student, or an admin) and returns a short-lived signed Cloudinary download URL.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Signed download URL generated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 downloadUrl: { type: string, format: uri }
 *                 expiresInSeconds: { type: integer, example: 300 }
 *                 resume: { $ref: '#/components/schemas/ResumeMetadata' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
// Protected resume download/access check (accessible to student owner, job recruiter, or admin)
router.get('/resumes/:id/access', authenticateToken, getResumeAccess)

/**
 * @openapi
 * /api/student/recommendations:
 *   get:
 *     operationId: getStudentRecommendations
 *     tags: [Students, Jobs]
 *     summary: Retrieve personalized ranked job recommendations for the authenticated student
 *     description: Executes two-stage candidate retrieval (Atlas `$vectorSearch` when enabled or deterministic MongoDB fallback) and multi-factor re-ranking (semantic hybrid match, exponential freshness decay, student behavioral boost, and dismissal penalties). Excludes already-applied, dismissed, inactive, and expired jobs. Supports cold-start mode for incomplete profiles without fabricating match scores.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 20, default: 10 }
 *       - in: query
 *         name: type
 *         schema: { type: string }
 *       - in: query
 *         name: arrangement
 *         schema: { type: string }
 *       - in: query
 *         name: location
 *         schema: { type: string }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Personalized job recommendations returned.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/RecommendationFeedResponse' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/recommendations', authenticateToken, requireRole('student'), getRecommendations)

/**
 * @openapi
 * /api/student/recommendations/{jobId}/feedback:
 *   post:
 *     operationId: submitStudentRecommendationFeedback
 *     tags: [Students, Jobs]
 *     summary: Record behavioral feedback for a recommended job
 *     description: Records `click`, `save`, `apply`, or `dismiss` feedback tied to a server-issued `impressionId` for the authenticated student. Validates against stored server impressions to prevent score tampering and cross-student manipulation.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: jobId
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RecommendationFeedbackRequest'
 *     responses:
 *       '201':
 *         description: Recommendation feedback recorded.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data: { type: object, additionalProperties: true }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.post(
  '/recommendations/:jobId/feedback',
  authenticateToken,
  requireRole('student'),
  validateBody(recommendationFeedbackSchema),
  submitRecommendationFeedback
)

/**
 * @openapi
 * /api/student/skill-gap:
 *   get:
 *     operationId: getStudentSkillGapAnalysis
 *     tags: [Students, Skills]
 *     summary: Generate prioritized Skill Gap Analysis and prerequisite-ordered Learning Roadmap
 *     description: Compares the authenticated student's verified normalized skills against either a specific active job (`jobId`) or top-N active jobs matching a target role (`role`), computes real market demand frequency, topologically orders missing skills and prerequisites, generates progressive milestones, and persists the roadmap.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: jobId
 *         schema: { type: string }
 *         description: Active job ID for job-level skill gap analysis.
 *       - in: query
 *         name: role
 *         schema: { type: string }
 *         description: Target role or domain (e.g., Frontend Developer, Backend Developer, Data Scientist) for role-level analysis.
 *       - in: query
 *         name: topN
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *     responses:
 *       '200':
 *         description: Skill gap analysis and persisted learning roadmap returned.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     roadmap: { $ref: '#/components/schemas/LearningRoadmap' }
 *                     supportedRoles:
 *                       type: array
 *                       items: { type: string }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/skill-gap', authenticateToken, requireRole('student'), getSkillGapAnalysis)

/**
 * @openapi
 * /api/student/skill-gap/{roadmapId}/skills/{slug}:
 *   patch:
 *     operationId: updateStudentRoadmapSkillProgress
 *     tags: [Students, Skills]
 *     summary: Update learning progress for a roadmap skill and optionally sync to StudentProfile
 *     description: Updates the learning status (`pending`, `in_progress`, `completed`) of a skill on a roadmap owned by the authenticated student. When `syncToProfile` is true and the skill is `completed`, adds the canonical skill to the student's verified profile and triggers recommendation cache invalidation and embedding refresh.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: roadmapId
 *         required: true
 *         schema: { type: string }
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateRoadmapSkillRequest'
 *     responses:
 *       '200':
 *         description: Learning progress updated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     roadmap: { $ref: '#/components/schemas/LearningRoadmap' }
 *                     profileSynced: { type: boolean }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch(
  '/skill-gap/:roadmapId/skills/:slug',
  authenticateToken,
  requireRole('student'),
  validateBody(updateRoadmapSkillSchema),
  updateSkillGapProgress
)

export default router
