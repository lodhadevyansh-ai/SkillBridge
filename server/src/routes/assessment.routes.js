import express from 'express'
import {
  createAssessment,
  listJobAssessments,
  assignAssessment,
  getStudentAssessments,
  submitAssessment,
  gradeSubmission,
} from '../controllers/assessment.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import {
  createAssessmentSchema,
  assignAssessmentSchema,
  submitAssessmentSchema,
  gradeSubmissionSchema,
} from '../validators/assessment.validator.js'

const router = express.Router()

/**
 * @openapi
 * /api/assessments:
 *   post:
 *     operationId: createAssessment
 *     tags: [Assessments, Recruiters]
 *     summary: Create a reusable assessment for an owned job
 *     description: Validates assessment type, instructions, resource links, score thresholds, and default deadline, associating ownership strictly with the authenticated recruiter.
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
 *             $ref: '#/components/schemas/CreateAssessmentRequest'
 *     responses:
 *       '201':
 *         description: Assessment created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/Assessment' }
 *                 message: { type: string }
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
  '/',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(createAssessmentSchema),
  createAssessment
)

/**
 * @openapi
 * /api/assessments/student:
 *   get:
 *     operationId: getStudentAssessments
 *     tags: [Assessments, Students]
 *     summary: List assessments assigned to the authenticated student
 *     description: Resolves student identity strictly from authentication, auto-expires overdue assigned assessments, and supports status filters (`all`, `pending`, `assigned`, `submitted`, `graded`, `expired`) with pagination.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [all, pending, assigned, submitted, graded, expired], default: all }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *     responses:
 *       '200':
 *         description: Assigned assessments retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/StudentAssessmentItem' }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/student', authenticateToken, requireRole('student'), getStudentAssessments)

/**
 * @openapi
 * /api/assessments/job/{jobId}:
 *   get:
 *     operationId: listJobAssessments
 *     tags: [Assessments, Recruiters]
 *     summary: List assessments and candidate submissions for an owned job
 *     description: Returns all reusable assessments created for the job along with enriched candidate submission statuses for recruiter evaluation.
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
 *         description: Job assessments and submissions retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     assessments:
 *                       type: array
 *                       items: { $ref: '#/components/schemas/Assessment' }
 *                     submissions:
 *                       type: array
 *                       items: { $ref: '#/components/schemas/AssessmentSubmission' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/job/:jobId', authenticateToken, requireRole('recruiter'), listJobAssessments)

/**
 * @openapi
 * /api/assessments/{id}/assign:
 *   post:
 *     operationId: assignAssessment
 *     tags: [Assessments, Recruiters]
 *     summary: Assign an existing assessment to one or more candidate applications
 *     description: Creates unique AssessmentSubmission records with server-calculated deadlines, transitions candidates to the configured assessment stage via pipelineStateMachine, and dispatches email + in-app notifications.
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
 *             $ref: '#/components/schemas/AssignAssessmentRequest'
 *     responses:
 *       '201':
 *         description: Assessment assigned successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     assignedCount: { type: integer }
 *                     dueAt: { type: string, format: 'date-time' }
 *                     submissions:
 *                       type: array
 *                       items: { $ref: '#/components/schemas/AssessmentSubmission' }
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
  '/:id/assign',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(assignAssessmentSchema),
  assignAssessment
)

/**
 * @openapi
 * /api/assessments/submissions/{id}/submit:
 *   post:
 *     operationId: submitAssessmentSubmission
 *     tags: [Assessments, Students]
 *     summary: Submit student work for an assigned assessment before dueAt
 *     description: Verifies submission ownership, validates safe HTTP/HTTPS submission URL (blocking executable links), enforces server-side deadline (`now <= dueAt`), and records server `submittedAt`.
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
 *             $ref: '#/components/schemas/SubmitAssessmentRequest'
 *     responses:
 *       '200':
 *         description: Assessment submitted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/AssessmentSubmission' }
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
  '/submissions/:id/submit',
  authenticateToken,
  requireRole('student'),
  validateBody(submitAssessmentSchema),
  submitAssessment
)

/**
 * @openapi
 * /api/assessments/submissions/{id}/grade:
 *   patch:
 *     operationId: gradeAssessmentSubmission
 *     tags: [Assessments, Recruiters]
 *     summary: Grade a submitted assessment and optionally auto-advance on pass
 *     description: Validates recruiter ownership and score against `maxScore`, derives `passed = score >= passingScore` strictly on the server, optionally advances passing candidates through `pipelineStateMachine`, and notifies the student.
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
 *             $ref: '#/components/schemas/GradeSubmissionRequest'
 *     responses:
 *       '200':
 *         description: Assessment graded successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/AssessmentSubmission' }
 *                 autoAdvanceResult: { type: object, additionalProperties: true }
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
router.patch(
  '/submissions/:id/grade',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(gradeSubmissionSchema),
  gradeSubmission
)

export default router
