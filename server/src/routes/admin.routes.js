import express from 'express'
import {
  getAdminDashboard,
  getAdminUsers,
  suspendUser,
  activateUser,
  getAdminJobs,
  approveJob,
  removeJob,
  getAuditLogs,
  getAdminSettings,
  updateAdminSettings,
} from '../controllers/admin.controller.js'
import { getAdminAnalytics } from '../controllers/analytics.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import { suspendUserSchema, removeJobSchema } from '../validators/admin.validator.js'

const router = express.Router()

/**
 * @openapi
 * /api/admin/dashboard:
 *   get:
 *     operationId: getAdminDashboard
 *     tags: [Admin]
 *     summary: Retrieve platform-wide admin dashboard overview
 *     description: Returns platform KPIs (users, recruiters, jobs, applications, moderation queue) for administrators.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Admin dashboard retrieved.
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
// All routes require authenticated admin role
router.get('/dashboard', authenticateToken, requireRole('admin'), getAdminDashboard)

/**
 * @openapi
 * /api/admin/analytics:
 *   get:
 *     operationId: getAdminAnalytics
 *     tags: [Admin]
 *     summary: Retrieve platform-wide analytics metrics
 *     description: Returns growth, hiring activity, and moderation analytics across the entire SkillBridge platform.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Platform analytics retrieved.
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
router.get('/analytics', authenticateToken, requireRole('admin'), getAdminAnalytics)

/**
 * @openapi
 * /api/admin/users:
 *   get:
 *     operationId: listAdminUsers
 *     tags: [Admin]
 *     summary: List and filter platform users (paginated)
 *     description: Returns sanitized public user records (never password hashes or token secrets) with role, status, and search filters.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: role
 *         schema: { type: string, enum: [all, student, recruiter, admin] }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [all, active, suspended, archived] }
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
 *         description: Paginated users list.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 users:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/User' }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/users', authenticateToken, requireRole('admin'), getAdminUsers)

/**
 * @openapi
 * /api/admin/users/{id}/suspend:
 *   patch:
 *     operationId: suspendUserByAdmin
 *     tags: [Admin]
 *     summary: Suspend a user account
 *     description: Marks the target user as `suspended`, records an immutable audit log entry, and blocks future authentication.
 *     x-required-role: admin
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
 *             $ref: '#/components/schemas/SuspendUserRequest'
 *     responses:
 *       '200':
 *         description: User suspended.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 user: { $ref: '#/components/schemas/User' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/users/:id/suspend', authenticateToken, requireRole('admin'), validateBody(suspendUserSchema), suspendUser)

/**
 * @openapi
 * /api/admin/users/{id}/activate:
 *   patch:
 *     operationId: activateUserByAdmin
 *     tags: [Admin]
 *     summary: Reactivate a suspended user account
 *     description: Restores user status to `active` and writes an audit log entry.
 *     x-required-role: admin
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
 *         description: User reactivated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 user: { $ref: '#/components/schemas/User' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/users/:id/activate', authenticateToken, requireRole('admin'), activateUser)

/**
 * @openapi
 * /api/admin/jobs:
 *   get:
 *     operationId: listAdminJobs
 *     tags: [Admin, Jobs]
 *     summary: List all platform jobs for moderation (paginated)
 *     description: Returns paginated job postings including active, draft, under-review, closed, and archived listings.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [all, Active, Draft, Closed, Under Review, archived] }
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
 *         description: Paginated admin job list.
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
 */
router.get('/jobs', authenticateToken, requireRole('admin'), getAdminJobs)

/**
 * @openapi
 * /api/admin/jobs/{id}/approve:
 *   patch:
 *     operationId: approveJobByAdmin
 *     tags: [Admin, Jobs]
 *     summary: Approve a job posting
 *     description: Marks a moderated job posting as `Active` and logs the approval in `AuditLog`.
 *     x-required-role: admin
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
 *         description: Job approved.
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
router.patch('/jobs/:id/approve', authenticateToken, requireRole('admin'), approveJob)

/**
 * @openapi
 * /api/admin/jobs/{id}:
 *   delete:
 *     operationId: removeJobByAdmin
 *     tags: [Admin, Jobs]
 *     summary: Remove or archive a job posting during moderation
 *     description: Removes or archives a policy-violating job posting and records the moderation reason in `AuditLog`.
 *     x-required-role: admin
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
 *             $ref: '#/components/schemas/RemoveJobRequest'
 *     responses:
 *       '200':
 *         description: Job removed.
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
router.delete('/jobs/:id', authenticateToken, requireRole('admin'), validateBody(removeJobSchema), removeJob)

/**
 * @openapi
 * /api/admin/settings:
 *   get:
 *     operationId: getAdminSettings
 *     tags: [Admin]
 *     summary: Retrieve platform administration settings
 *     description: Returns current platform-wide moderation and governance configuration.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Settings retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 settings: { type: object, additionalProperties: true }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *   put:
 *     operationId: updateAdminSettings
 *     tags: [Admin]
 *     summary: Update platform administration settings
 *     description: Persists updated platform governance settings and records an audit log entry.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateAdminSettingsRequest'
 *     responses:
 *       '200':
 *         description: Settings updated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 settings: { type: object, additionalProperties: true }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
// Settings endpoints
router.get('/settings', authenticateToken, requireRole('admin'), getAdminSettings)
router.put('/settings', authenticateToken, requireRole('admin'), updateAdminSettings)

/**
 * @openapi
 * /api/admin/audit-logs:
 *   get:
 *     operationId: listAdminAuditLogs
 *     tags: [Admin]
 *     summary: Retrieve paginated administrative audit logs
 *     description: Returns immutable audit trail records sorted newest-first, filterable by action or target type/ID.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: action
 *         schema: { type: string }
 *       - in: query
 *         name: targetType
 *         schema: { type: string }
 *       - in: query
 *         name: targetId
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *     responses:
 *       '200':
 *         description: Paginated audit logs retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 logs:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/AuditLog' }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
// Audit logs endpoint
router.get('/audit-logs', authenticateToken, requireRole('admin'), getAuditLogs)

export default router
