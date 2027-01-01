import express from 'express'
import {
  getRecruiterDashboard,
  getRecruiterDashboardStats,
  getRecruiterProfile,
  updateRecruiterProfile,
  getRecruiterJobs,
  getRecruiterJobById,
  getJobBoard,
  createJob,
  updateJob,
  publishJob,
  closeJob,
  deleteJob,
  getRecruiterCandidates,
  getRecruiterCandidateById,
  updateCandidateStage,
  bulkUpdateStage,
  scheduleInterview,
  addCandidateNote,
} from '../controllers/recruiter.controller.js'
import { getRecruiterAnalytics } from '../controllers/analytics.controller.js'
import {
  getJobPipeline,
  assignJobPipeline,
} from '../controllers/pipeline.controller.js'
import { assignJobPipelineSchema } from '../validators/pipeline.validator.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import { createJobSchema, updateJobSchema } from '../validators/job.validator.js'
import {
  updateCandidateStageSchema,
  bulkUpdateStageSchema,
  scheduleInterviewSchema,
  addNoteSchema,
} from '../validators/recruiter.validator.js'

const router = express.Router()

/**
 * @openapi
 * /api/recruiter/dashboard:
 *   get:
 *     operationId: getRecruiterDashboard
 *     tags: [Recruiters]
 *     summary: Retrieve recruiter workspace dashboard
 *     description: Returns pipeline metrics, active jobs summary, and recent applicants strictly scoped to jobs owned by the authenticated recruiter.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Recruiter dashboard retrieved.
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
// All recruiter routes require authenticated recruiter role
router.get('/dashboard', authenticateToken, requireRole('recruiter'), getRecruiterDashboard)

/**
 * @openapi
 * /api/recruiter/dashboard/stats:
 *   get:
 *     operationId: getRecruiterDashboardStats
 *     tags: [Recruiters]
 *     summary: Retrieve recruiter KPI statistics
 *     description: Returns applicant, shortlisted, interview, and active job counters for the authenticated recruiter's jobs.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Recruiter stats retrieved.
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
router.get('/dashboard/stats', authenticateToken, requireRole('recruiter'), getRecruiterDashboardStats)

/**
 * @openapi
 * /api/recruiter/profile:
 *   get:
 *     operationId: getRecruiterProfile
 *     tags: [Recruiters]
 *     summary: Retrieve authenticated recruiter's company profile
 *     description: Returns company details and recruiter settings for the authenticated recruiter account.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Recruiter profile retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 profile: { $ref: '#/components/schemas/RecruiterProfile' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *   put:
 *     operationId: updateRecruiterProfile
 *     tags: [Recruiters]
 *     summary: Update authenticated recruiter's company profile
 *     description: Updates company metadata (name, headquarters, website, industry, description) owned by the authenticated recruiter.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateRecruiterProfileRequest'
 *     responses:
 *       '200':
 *         description: Recruiter profile updated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 profile: { $ref: '#/components/schemas/RecruiterProfile' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/profile', authenticateToken, requireRole('recruiter'), getRecruiterProfile)
router.put('/profile', authenticateToken, requireRole('recruiter'), updateRecruiterProfile)

/**
 * @openapi
 * /api/recruiter/analytics:
 *   get:
 *     operationId: getRecruiterAnalytics
 *     tags: [Recruiters]
 *     summary: Retrieve recruiter hiring analytics
 *     description: Returns conversion funnel, applicant volume per job, and stage distribution strictly for the authenticated recruiter.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Recruiter analytics retrieved.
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
router.get('/analytics', authenticateToken, requireRole('recruiter'), getRecruiterAnalytics)

/**
 * @openapi
 * /api/recruiter/jobs:
 *   get:
 *     operationId: listRecruiterJobs
 *     tags: [Recruiters, Jobs]
 *     summary: List jobs owned by the authenticated recruiter
 *     description: Returns paginated job postings created by the authenticated recruiter (sorted newest-first).
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [all, Active, Draft, Closed, Under Review] }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *     responses:
 *       '200':
 *         description: Recruiter jobs retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 jobs:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Job' }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *   post:
 *     operationId: createRecruiterJob
 *     tags: [Recruiters, Jobs]
 *     summary: Create a new job posting
 *     description: Creates a new job owned by the authenticated recruiter's account and company.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateJobRequest'
 *     responses:
 *       '201':
 *         description: Job created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 job: { $ref: '#/components/schemas/Job' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/jobs', authenticateToken, requireRole('recruiter'), getRecruiterJobs)
router.post('/jobs', authenticateToken, requireRole('recruiter'), validateBody(createJobSchema), createJob)

/**
 * @openapi
 * /api/recruiter/jobs/{id}:
 *   get:
 *     operationId: getRecruiterJobById
 *     tags: [Recruiters, Jobs]
 *     summary: Retrieve a specific job owned by the recruiter
 *     description: Returns full job details. Enforces ownership — recruiters cannot read another recruiter's private job management record.
 *     x-required-role: recruiter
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
 *         description: Job retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 job: { $ref: '#/components/schemas/Job' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *   put:
 *     operationId: updateRecruiterJob
 *     tags: [Recruiters, Jobs]
 *     summary: Update an owned job posting
 *     description: Applies validated partial updates to a job owned by the authenticated recruiter.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateJobRequest'
 *     responses:
 *       '200':
 *         description: Job updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 job: { $ref: '#/components/schemas/Job' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *   delete:
 *     operationId: deleteOrArchiveRecruiterJob
 *     tags: [Recruiters, Jobs]
 *     summary: Delete or soft-archive an owned job posting
 *     description: Soft-archives the job (`isArchived=true`, `deletedAt`, `status='Closed'`) if applications exist to preserve historical records; otherwise hard-deletes it. Restricted to the owning recruiter.
 *     x-required-role: recruiter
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
 *         description: Job deleted or archived.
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
router.get('/jobs/:id', authenticateToken, requireRole('recruiter'), getRecruiterJobById)

/**
 * @openapi
 * /api/recruiter/jobs/{jobId}/pipeline:
 *   get:
 *     operationId: getRecruiterJobPipeline
 *     tags: [Recruiters, Pipelines]
 *     summary: Fetch or initialize the active hiring pipeline for an owned job
 *     description: Returns the HiringPipeline assigned to the job. For legacy jobs without a pipelineId, safely and idempotently initializes an independent default 8-stage pipeline.
 *     x-required-role: recruiter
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
 *         description: Active job pipeline retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/HiringPipeline' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *   put:
 *     operationId: assignRecruiterJobPipeline
 *     tags: [Recruiters, Pipelines]
 *     summary: Assign a saved template or custom hiring pipeline to an owned job
 *     description: Creates or updates an independent job-specific HiringPipeline without mutating reusable source templates. Returns HTTP 409 (`STAGE_HAS_ACTIVE_CANDIDATES`) if replacing a pipeline would orphan active candidate applications without explicit `stageMigrations`.
 *     x-required-role: recruiter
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
 *             $ref: '#/components/schemas/AssignJobPipelineRequest'
 *     responses:
 *       '200':
 *         description: Pipeline assigned to job.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/HiringPipeline' }
 *                 message: { type: string }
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
router.get('/jobs/:jobId/pipeline', authenticateToken, requireRole('recruiter'), getJobPipeline)
router.put(
  '/jobs/:jobId/pipeline',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(assignJobPipelineSchema),
  assignJobPipeline
)

/**
 * @openapi
 * /api/recruiter/jobs/{jobId}/board:
 *   get:
 *     operationId: getRecruiterJobBoard
 *     tags: [Recruiters, Pipelines, Applications]
 *     summary: Retrieve Kanban board columns and grouped candidate cards for an owned job
 *     description: Resolves the job's assigned HiringPipeline (or initializes the default pipeline idempotently for legacy jobs) and returns ordered stage columns with grouped candidate cards and accurate counts using batched lean queries.
 *     x-required-role: recruiter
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
 *         description: Kanban board payload retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/JobBoardData' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/jobs/:jobId/board', authenticateToken, requireRole('recruiter'), getJobBoard)
router.put('/jobs/:id', authenticateToken, requireRole('recruiter'), validateBody(updateJobSchema), updateJob)

/**
 * @openapi
 * /api/recruiter/jobs/{id}/publish:
 *   patch:
 *     operationId: publishRecruiterJob
 *     tags: [Recruiters, Jobs]
 *     summary: Publish a draft or closed job posting
 *     description: Sets job status to `Active`. Restricted to the owning recruiter.
 *     x-required-role: recruiter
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
 *         description: Job published.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 job: { $ref: '#/components/schemas/Job' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/jobs/:id/publish', authenticateToken, requireRole('recruiter'), publishJob)

/**
 * @openapi
 * /api/recruiter/jobs/{id}/close:
 *   patch:
 *     operationId: closeRecruiterJob
 *     tags: [Recruiters, Jobs]
 *     summary: Close an active job posting
 *     description: Sets job status to `Closed` so it no longer accepts new applications. Restricted to the owning recruiter.
 *     x-required-role: recruiter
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
 *         description: Job closed.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 job: { $ref: '#/components/schemas/Job' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/jobs/:id/close', authenticateToken, requireRole('recruiter'), closeJob)
router.delete('/jobs/:id', authenticateToken, requireRole('recruiter'), deleteJob)

/**
 * @openapi
 * /api/recruiter/candidates:
 *   get:
 *     operationId: listRecruiterCandidates
 *     tags: [Recruiters, Applications]
 *     summary: List candidates who applied to the recruiter's jobs
 *     description: Returns applications scoped strictly to jobs owned by the authenticated recruiter, with optional job, status, and search filters.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: jobId
 *         schema: { type: string }
 *       - in: query
 *         name: status
 *         schema: { type: string }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Candidate list retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 candidates:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Application' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/candidates', authenticateToken, requireRole('recruiter'), getRecruiterCandidates)

/**
 * @openapi
 * /api/recruiter/applications:
 *   get:
 *     operationId: listRecruiterApplications
 *     tags: [Recruiters, Applications]
 *     summary: Alias to list applications for the recruiter's jobs
 *     description: Returns the same recruiter-scoped candidate applications list as `GET /api/recruiter/candidates`.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: jobId
 *         schema: { type: string }
 *       - in: query
 *         name: status
 *         schema: { type: string }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Recruiter applications retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 candidates:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Application' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/applications', authenticateToken, requireRole('recruiter'), getRecruiterCandidates)

/**
 * @openapi
 * /api/recruiter/candidates/{id}:
 *   get:
 *     operationId: getRecruiterCandidateById
 *     tags: [Recruiters, Applications]
 *     summary: Retrieve detailed candidate application record
 *     description: Returns candidate profile summary, resume metadata, timeline, interview details, and recruiter notes. Enforces job ownership.
 *     x-required-role: recruiter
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
 *         description: Candidate record retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 candidate: { $ref: '#/components/schemas/Application' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
/**
 * @openapi
 * /api/recruiter/candidates/bulk-stage:
 *   post:
 *     operationId: bulkUpdateRecruiterCandidateStage
 *     tags: [Recruiters, Applications]
 *     summary: Atomically transition multiple selected candidates to a new pipeline stage
 *     description: Validates recruiter ownership and state-machine transition rules for EVERY application before applying changes inside a single MongoDB transaction. Rejects the entire batch with HTTP 400 (`INVALID_STAGE_TRANSITION`) or HTTP 403 (`FORBIDDEN`) if any application fails validation (zero partial updates).
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BulkUpdateStageRequest'
 *     responses:
 *       '200':
 *         description: Batch stage transition committed atomically.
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
 *                     updatedCount: { type: integer, example: 3 }
 *                     stage: { type: string, example: 'interview' }
 *                     stageLabel: { type: string, example: 'Interview' }
 *                     updatedApplicationIds:
 *                       type: array
 *                       items: { type: string }
 *                     applications:
 *                       type: array
 *                       items: { $ref: '#/components/schemas/Application' }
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
  '/candidates/bulk-stage',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(bulkUpdateStageSchema),
  bulkUpdateStage
)

router.get('/candidates/:id', authenticateToken, requireRole('recruiter'), getRecruiterCandidateById)

/**
 * @openapi
 * /api/recruiter/candidates/{id}/stage:
 *   patch:
 *     operationId: updateRecruiterCandidateStage
 *     tags: [Recruiters, Applications]
 *     summary: Update a candidate's recruitment pipeline stage
 *     description: Atomically updates the application status, adjusts `Job.shortlistedCount` on shortlist transitions without duplicate increments, and creates a candidate notification inside a MongoDB transaction. Enforces job ownership.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateCandidateStageRequest'
 *     responses:
 *       '200':
 *         description: Candidate stage updated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 candidate: { $ref: '#/components/schemas/Application' }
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
  '/candidates/:id/stage',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(updateCandidateStageSchema),
  updateCandidateStage
)

/**
 * @openapi
 * /api/recruiter/candidates/{id}/interview:
 *   post:
 *     operationId: scheduleCandidateInterview
 *     tags: [Recruiters, Applications]
 *     summary: Schedule or update a candidate interview
 *     description: Persists interview date, time, mode, meeting URL, and instructions, updates stage to `interview`, and dispatches email + in-app notifications. Enforces job ownership.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ScheduleInterviewRequest'
 *     responses:
 *       '200':
 *         description: Interview scheduled successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 candidate: { $ref: '#/components/schemas/Application' }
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
  '/candidates/:id/interview',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(scheduleInterviewSchema),
  scheduleInterview
)

/**
 * @openapi
 * /api/recruiter/candidates/{id}/notes:
 *   post:
 *     operationId: addCandidateNote
 *     tags: [Recruiters, Applications]
 *     summary: Add an internal recruiter evaluation note to a candidate
 *     description: Appends an internal note to the candidate application record. Restricted to the recruiter owning the job.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AddCandidateNoteRequest'
 *     responses:
 *       '200':
 *         description: Note added successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 candidate: { $ref: '#/components/schemas/Application' }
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
  '/candidates/:id/notes',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(addNoteSchema),
  addCandidateNote
)

export default router
