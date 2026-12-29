import { Router } from 'express'
import { authenticateToken } from '../middleware/auth.middleware.js'
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '../controllers/notification.controller.js'

const router = Router()

// All notification routes require authentication
router.use(authenticateToken)

/**
 * @openapi
 * /api/notifications:
 *   get:
 *     operationId: getNotifications
 *     tags: [Notifications]
 *     summary: Retrieve paginated notifications for the authenticated user
 *     description: Returns notifications owned by the authenticated user sorted newest-first, along with unread count and pagination metadata.
 *     x-required-role: authenticated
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
 *       - in: query
 *         name: unreadOnly
 *         schema: { type: boolean }
 *     responses:
 *       '200':
 *         description: Notifications retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Notification' }
 *                 unreadCount: { type: integer, minimum: 0 }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 */
router.get('/', getNotifications)

/**
 * @openapi
 * /api/notifications/read-all:
 *   patch:
 *     operationId: markAllNotificationsAsRead
 *     tags: [Notifications]
 *     summary: Mark all notifications as read
 *     description: Marks every unread notification owned by the authenticated user as read.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     responses:
 *       '200':
 *         description: All notifications marked as read.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.patch('/read-all', markAllNotificationsAsRead)

/**
 * @openapi
 * /api/notifications/{id}/read:
 *   patch:
 *     operationId: markNotificationAsRead
 *     tags: [Notifications]
 *     summary: Mark a single notification as read
 *     description: Marks a specific notification as read. Ownership is verified against the authenticated user.
 *     x-required-role: authenticated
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
 *         description: Notification marked as read.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 notification: { $ref: '#/components/schemas/Notification' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/:id/read', markNotificationAsRead)

export default router

