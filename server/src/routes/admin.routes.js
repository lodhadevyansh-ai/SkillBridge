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
import {
  getAdminAnalytics,
  getRecommendationAnalytics,
} from '../controllers/analytics.controller.js'
import {
  listAdminSkills,
  createAdminSkill,
  updateAdminSkill,
  mergeAdminSkills,
} from '../controllers/skill.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import { suspendUserSchema, removeJobSchema } from '../validators/admin.validator.js'
import {
  createSkillSchema,
  updateSkillSchema,
  mergeSkillsSchema,
} from '../validators/skill.validator.js'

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
 * /api/admin/analytics/recommendations:
 *   get:
 *     operationId: getRecommendationAnalytics
 *     tags: [Admin]
 *     summary: Retrieve online recommendation quality and engagement analytics
 *     description: Aggregates RecommendationFeedback events (impressions, clicks, saves, applications, dismissals) into CTR, save rate, application conversion rate, dismiss rate, rank-position breakdown, and daily time-series trends.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: range
 *         required: false
 *         description: Time window for online feedback aggregation.
 *         schema:
 *           type: string
 *           enum: [7d, 30d, 90d, all]
 *           default: 30d
 *     responses:
 *       '200':
 *         description: Online recommendation analytics retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/RecommendationAnalyticsData' }
 *                 analytics: { $ref: '#/components/schemas/RecommendationAnalyticsData' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/analytics/recommendations', authenticateToken, requireRole('admin'), getRecommendationAnalytics)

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

/**
 * @openapi
 * /api/admin/skills:
 *   get:
 *     operationId: listAdminSkills
 *     tags: [Admin, Skills]
 *     summary: List and filter canonical skills in the Skill Taxonomy (Admin)
 *     description: Returns paginated active and inactive canonical skill records with search, category, and status filters.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *       - in: query
 *         name: category
 *         schema: { type: string }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [all, active, inactive] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *     responses:
 *       '200':
 *         description: Paginated taxonomy skills returned.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Skill' }
 *                 categories:
 *                   type: array
 *                   items: { type: string }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/skills', authenticateToken, requireRole('admin'), listAdminSkills)

/**
 * @openapi
 * /api/admin/skills:
 *   post:
 *     operationId: createAdminSkill
 *     tags: [Admin, Skills]
 *     summary: Create a new canonical skill in the taxonomy
 *     description: Creates a new canonical skill with uniqueness, alias-collision, parent-hierarchy, and related-skill validation. Refreshes the taxonomy cache and records an audit log.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SkillCreateRequest'
 *     responses:
 *       '201':
 *         description: Skill created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data: { $ref: '#/components/schemas/Skill' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '409':
 *         $ref: '#/components/responses/Conflict'
 */
router.post(
  '/skills',
  authenticateToken,
  requireRole('admin'),
  validateBody(createSkillSchema),
  createAdminSkill
)

/**
 * @openapi
 * /api/admin/skills/merge:
 *   post:
 *     operationId: mergeAdminSkills
 *     tags: [Admin, Skills]
 *     summary: Merge a duplicate skill into an existing canonical skill
 *     description: Atomically merges aliases and related links from sourceSkillId into targetSkillId, rewires taxonomy hierarchy and StudentProfile references without deleting history, deactivates the source skill, refreshes the taxonomy cache, and logs an audit event.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SkillMergeRequest'
 *     responses:
 *       '200':
 *         description: Skills merged successfully.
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
 *                     target: { $ref: '#/components/schemas/Skill' }
 *                     deactivatedSource: { type: object, additionalProperties: true }
 *                     updatedProfilesCount: { type: integer }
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
  '/skills/merge',
  authenticateToken,
  requireRole('admin'),
  validateBody(mergeSkillsSchema),
  mergeAdminSkills
)

/**
 * @openapi
 * /api/admin/skills/{id}:
 *   put:
 *     operationId: updateAdminSkill
 *     tags: [Admin, Skills]
 *     summary: Update an existing canonical skill in the taxonomy
 *     description: Updates allowlisted skill fields (aliases, category, parentSkillSlug, relatedSlugs, learningResources, demandScore, learningTips, estHours, isActive) with alias-collision and cycle checks. Refreshes cache and logs an audit event.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         description: Skill MongoDB ObjectId or stable slug.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SkillUpdateRequest'
 *     responses:
 *       '200':
 *         description: Skill updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data: { $ref: '#/components/schemas/Skill' }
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
  '/skills/:id',
  authenticateToken,
  requireRole('admin'),
  validateBody(updateSkillSchema),
  updateAdminSkill
)

export default router
