import express from 'express'
import {
  listPipelines,
  createPipeline,
  updatePipeline,
} from '../controllers/pipeline.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import {
  createPipelineSchema,
  updatePipelineSchema,
} from '../validators/pipeline.validator.js'

const router = express.Router()

/**
 * @openapi
 * /api/recruiter/pipelines:
 *   get:
 *     operationId: listRecruiterPipelines
 *     tags: [Recruiters, Pipelines]
 *     summary: List authenticated recruiter's saved hiring pipeline templates
 *     description: Returns paginated reusable hiring pipeline templates (`jobId = null`) owned exclusively by the authenticated recruiter.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *     responses:
 *       '200':
 *         description: Saved pipeline templates retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/HiringPipeline' }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *   post:
 *     operationId: createRecruiterPipeline
 *     tags: [Recruiters, Pipelines]
 *     summary: Create a custom reusable hiring pipeline template
 *     description: Validates stage configuration, generates stable server-side stageIds, verifies transition references and canonical categories, and saves the template under the authenticated recruiter.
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
 *             $ref: '#/components/schemas/CreatePipelineRequest'
 *     responses:
 *       '201':
 *         description: Pipeline template created.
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
 */
router.get('/', authenticateToken, requireRole('recruiter'), listPipelines)
router.post(
  '/',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(createPipelineSchema),
  createPipeline
)

/**
 * @openapi
 * /api/recruiter/pipelines/{id}:
 *   put:
 *     operationId: updateRecruiterPipeline
 *     tags: [Recruiters, Pipelines]
 *     summary: Update an owned hiring pipeline template or job-specific pipeline
 *     description: Updates name, stages, order, colors, transitions, or notifications. Protects active candidates by returning HTTP 409 (`STAGE_HAS_ACTIVE_CANDIDATES`) if a removed stage has active candidates without explicit `stageMigrations`.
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
 *             $ref: '#/components/schemas/UpdatePipelineRequest'
 *     responses:
 *       '200':
 *         description: Pipeline updated successfully.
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
router.put(
  '/:id',
  authenticateToken,
  requireRole('recruiter'),
  validateBody(updatePipelineSchema),
  updatePipeline
)

export default router
