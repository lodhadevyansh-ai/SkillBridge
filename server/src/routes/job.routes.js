import express from 'express'
import {
  getJobs,
  getJobById,
  getJobSkillMatch,
  toggleSaveJob,
  applyToJob,
  getApplicationStatus,
} from '../controllers/job.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import { applyJobSchema } from '../validators/application.validator.js'

const router = express.Router()

// Optional authentication for public browsing & skill match widgets
const optionalAuth = (req, res, next) => {
  const token = req.headers.authorization || req.cookies?.token
  if (token) {
    return authenticateToken(req, res, next)
  }
  next()
}

/**
 * @openapi
 * /api/jobs:
 *   get:
 *     operationId: listJobs
 *     tags: [Jobs]
 *     summary: Search and filter public active job listings
 *     description: Returns paginated active non-archived job listings with optional keyword search, filters, sorting, and facet counts. Optional authentication enriches results with bookmark and skill-match context.
 *     x-required-role: public
 *     security:
 *       - {}
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *         description: Keyword search across title, company, description, and skills.
 *       - in: query
 *         name: location
 *         schema: { type: string }
 *       - in: query
 *         name: type
 *         schema: { type: string }
 *         description: Job type filter (e.g., Full-time, Internship).
 *       - in: query
 *         name: arrangement
 *         schema: { type: string }
 *         description: Work arrangement (e.g., Remote, Hybrid, On-site).
 *       - in: query
 *         name: experience
 *         schema: { type: string }
 *       - in: query
 *         name: minSalary
 *         schema: { type: number, minimum: 0 }
 *       - in: query
 *         name: sort
 *         schema: { type: string, enum: [recent, salary_desc, salary_asc, relevance] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 10 }
 *     responses:
 *       '200':
 *         description: Paginated job listings.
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
 *                 facets: { type: object, additionalProperties: true }
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
router.get('/', optionalAuth, getJobs)

/**
 * @openapi
 * /api/jobs/{id}:
 *   get:
 *     operationId: getJobById
 *     tags: [Jobs]
 *     summary: Retrieve detailed job listing information
 *     description: Returns full details for a single job posting. Optional student authentication enriches the response with `skillMatch` analysis.
 *     x-required-role: public
 *     security:
 *       - {}
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Job detail retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 job: { $ref: '#/components/schemas/Job' }
 *                 skillMatch: { type: object, additionalProperties: true, nullable: true }
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/:id', optionalAuth, getJobById)

/**
 * @openapi
 * /api/jobs/{id}/skill-match:
 *   get:
 *     operationId: getJobSkillMatch
 *     tags: [Jobs]
 *     summary: Compute 4-factor Hybrid Semantic Match analysis between candidate and job
 *     description: Evaluates dense vector cosine similarity (40%), Skill Taxonomy proximity overlap (35%), experience/education fit (15%), and location/work-mode compatibility (10%). Automatically degrades to renormalized fallback weights when embeddings are unavailable, stale, or incompatible. Raw embedding vectors are never exposed.
 *     x-required-role: public
 *     security:
 *       - {}
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Hybrid semantic match analysis computed.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/SemanticMatchResponse' }
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/:id/skill-match', optionalAuth, getJobSkillMatch)

/**
 * @openapi
 * /api/jobs/{id}/save:
 *   post:
 *     operationId: toggleJobBookmark
 *     tags: [Jobs]
 *     summary: Bookmark or unbookmark a job posting
 *     description: Toggles saved status for the specified job in the authenticated student's profile.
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
 *         description: Bookmark status toggled.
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
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
// Protected endpoints requiring authenticated student role
router.post('/:id/save', authenticateToken, requireRole('student'), toggleSaveJob)

/**
 * @openapi
 * /api/jobs/{id}/apply:
 *   post:
 *     operationId: applyToJob
 *     tags: [Jobs, Applications]
 *     summary: Submit an application to an active job
 *     description: Atomically creates an `Application`, increments `Job.applicantsCount`, and creates a confirmation `Notification` inside a MongoDB transaction. Rejects archived/closed jobs with 400 and duplicate applications with 409.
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
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ApplyJobRequest'
 *     responses:
 *       '201':
 *         description: Application submitted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 application: { $ref: '#/components/schemas/Application' }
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
  '/:id/apply',
  authenticateToken,
  requireRole('student'),
  validateBody(applyJobSchema),
  applyToJob
)

/**
 * @openapi
 * /api/jobs/{id}/application-status:
 *   get:
 *     operationId: getJobApplicationStatus
 *     tags: [Jobs, Applications]
 *     summary: Check whether the student has already applied to a job
 *     description: Returns `hasApplied` boolean and current application status if an application exists for the authenticated student.
 *     x-required-role: student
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
 *         description: Application status retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 hasApplied: { type: boolean }
 *                 application: { $ref: '#/components/schemas/Application', nullable: true }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/:id/application-status', authenticateToken, requireRole('student'), getApplicationStatus)

export default router
