import express from 'express'
import {
  getStudentApplications,
  getApplicationDetails,
  withdrawApplication,
} from '../controllers/application.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import { withdrawApplicationSchema } from '../validators/application.validator.js'

const router = express.Router()

/**
 * @openapi
 * /api/applications:
 *   get:
 *     operationId: listStudentApplications
 *     tags: [Applications]
 *     summary: List student's job applications with filtering
 *     description: Returns all applications submitted by the authenticated student with summary status counts.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [all, applied, screening, shortlisted, assessment, interview, offer, hired, rejected, withdrawn]
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *         description: Filter by company name or job title.
 *       - in: query
 *         name: sort
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Student applications retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 applications:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Application' }
 *                 stats:
 *                   type: object
 *                   additionalProperties: { type: integer }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
// All routes require authenticated student role
router.get('/', authenticateToken, requireRole('student'), getStudentApplications)

/**
 * @openapi
 * /api/applications/{id}:
 *   get:
 *     operationId: getStudentApplicationById
 *     tags: [Applications]
 *     summary: Get full details and timeline for a student application
 *     description: Returns a single application owned by the authenticated student including status timeline and scheduled interview metadata.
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
 *         description: Application details retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 application: { $ref: '#/components/schemas/Application' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/:id', authenticateToken, requireRole('student'), getApplicationDetails)

/**
 * @openapi
 * /api/applications/{id}/withdraw:
 *   post:
 *     operationId: withdrawStudentApplication
 *     tags: [Applications]
 *     summary: Withdraw an active job application
 *     description: Atomically marks the application as `withdrawn` and updates job applicant/shortlisted counters inside a MongoDB transaction. Repeated withdrawals return 400.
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
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/WithdrawApplicationRequest'
 *     responses:
 *       '200':
 *         description: Application withdrawn successfully.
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
 */
router.post(
  '/:id/withdraw',
  authenticateToken,
  requireRole('student'),
  validateBody(withdrawApplicationSchema),
  withdrawApplication
)

export default router
