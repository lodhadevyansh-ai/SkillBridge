import { notificationStore } from '../db/notificationStore.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export const getNotifications = asyncHandler(async (req, res) => {
  const userId = req.user.id
  const { page, limit } = req.query
  const data = await notificationStore.getNotificationsPaginated(userId, { page, limit })

  res.json({
    success: true,
    notifications: data.notifications,
    unreadCount: data.unreadCount,
    pagination: data.pagination,
  })
})

export const markNotificationAsRead = asyncHandler(async (req, res) => {
  const userId = req.user.id
  const { id } = req.params
  const updated = notificationStore.markAsRead(userId, id)
  const { unreadCount } = await notificationStore.getNotificationsPaginated(userId, { page: 1, limit: 1 })

  res.json({
    success: true,
    notification: updated,
    unreadCount,
  })
})

export const markAllNotificationsAsRead = asyncHandler(async (req, res) => {
  const userId = req.user.id
  const updatedCount = notificationStore.markAllAsRead(userId)
  res.json({
    success: true,
    message: 'All notifications marked as read',
    updatedCount,
    unreadCount: 0,
  })
})
