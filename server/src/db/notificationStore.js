import { Notification } from '../models/Notification.js'
import { isDatabaseConnected } from '../config/database.js'
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js'

const NOTIFICATION_PROJECTION = 'id userId type title message link read metadata createdAt'

const INITIAL_NOTIFICATIONS = [
  // Recruiter Notifications (usr_recruiter_meera)
  {
    id: 'notif-rec-1',
    userId: 'usr_recruiter_meera',
    type: 'new_application',
    title: 'New Candidate Application',
    message: 'Nisha Khanna applied for Product Design Intern with 96% match score.',
    link: '/recruiter/candidates?jobId=job-1',
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 20).toISOString(),
    metadata: { jobId: 'job-1', candidateName: 'Nisha Khanna' },
  },
  {
    id: 'notif-rec-2',
    userId: 'usr_recruiter_meera',
    type: 'job_approved',
    title: 'Job Listing Approved',
    message: 'Your listing "Senior Frontend Architect" has passed platform moderation.',
    link: '/recruiter/jobs',
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    metadata: { jobId: 'job-17' },
  },
  {
    id: 'notif-rec-3',
    userId: 'usr_recruiter_meera',
    type: 'interview_updated',
    title: 'Interview Confirmed',
    message: 'Video meeting room generated for Nisha Khanna on 10 Nov at 03:30 PM.',
    link: '/recruiter/candidates?jobId=job-1',
    read: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    metadata: { candidateName: 'Nisha Khanna' },
  },

  // Admin Notifications (usr_admin_rohan)
  {
    id: 'notif-adm-1',
    userId: 'usr_admin_rohan',
    type: 'new_application',
    title: 'Listing Submitted for Moderation',
    message: 'Linear submitted "Senior Frontend Architect" for compliance check.',
    link: '/admin/jobs',
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    metadata: { jobId: 'job-17' },
  },
  {
    id: 'notif-adm-2',
    userId: 'usr_admin_rohan',
    type: 'recruiter_activity',
    title: 'New Recruiter Verified',
    message: 'Meera Kapoor at Linear verified company domain and workspace credentials.',
    link: '/admin/users',
    read: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
    metadata: { userId: 'usr_recruiter_meera' },
  },
]

let memoryNotifications = null

function readData() {
  if (!memoryNotifications) {
    memoryNotifications = INITIAL_NOTIFICATIONS.map((n) => ({ ...n }))
  }
  return memoryNotifications
}

function writeData(data) {
  memoryNotifications = data
}

export const notificationStore = {
  /**
   * Get all notifications for an authenticated user
   */
  getNotifications(userId) {
    if (!userId) return { notifications: [], unreadCount: 0 }
    const all = readData()
    const userNotifs = all
      .filter((n) => n.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    const unreadCount = userNotifs.filter((n) => !n.read).length
    return {
      notifications: userNotifs,
      unreadCount,
    }
  },

  /**
   * Mark a single notification as read
   */
  markAsRead(userId, notificationId) {
    const all = readData()
    const item = all.find((n) => n.id === notificationId)
    if (!item) {
      const err = new Error('Notification not found')
      err.status = 404
      throw err
    }
    if (item.userId !== userId) {
      const err = new Error('Access denied. You can only manage your own notifications.')
      err.status = 403
      throw err
    }

    item.read = true
    item.readAt = new Date().toISOString()
    writeData(all)

    if (isDatabaseConnected()) {
      Notification.updateOne({ id: notificationId, userId }, { $set: { read: true } }).catch(() => {})
    }

    return item
  },

  /**
   * Mark all notifications as read for a user
   */
  markAllAsRead(userId) {
    if (!userId) return 0
    const all = readData()
    let updatedCount = 0
    const now = new Date().toISOString()

    all.forEach((n) => {
      if (n.userId === userId && !n.read) {
        n.read = true
        n.readAt = now
        updatedCount++
      }
    })

    if (updatedCount > 0) {
      writeData(all)
    }

    if (isDatabaseConnected()) {
      Notification.updateMany({ userId, read: false }, { $set: { read: true } }).catch(() => {})
    }

    return updatedCount
  },

  async getNotificationsPaginated(userId, { page = 1, limit = 20 } = {}) {
    const { page: safePage, limit: safeLimit, skip } = parsePagination({
      page,
      limit,
      defaultLimit: 20,
    })

    if (isDatabaseConnected()) {
      const [docs, total, unreadCount] = await Promise.all([
        Notification.find({ userId })
          .select(NOTIFICATION_PROJECTION)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(safeLimit)
          .lean(),
        Notification.countDocuments({ userId }),
        Notification.countDocuments({ userId, read: false }),
      ])
      return {
        notifications: docs,
        unreadCount,
        pagination: buildPaginationMeta({ page: safePage, limit: safeLimit, total }),
      }
    }

    const base = this.getNotifications(userId)
    const total = base.notifications.length
    const paginated = base.notifications.slice(skip, skip + safeLimit)
    return {
      notifications: paginated,
      unreadCount: base.unreadCount,
      pagination: buildPaginationMeta({ page: safePage, limit: safeLimit, total }),
    }
  },

  /**
   * Create a new notification (supports optional MongoDB session for ACID transactions)
   */
  createNotification({ userId, type, title, message, link = null, metadata = {}, session = null }) {
    if (!userId || !title || !message) {
      throw new Error('userId, title, and message are required to create a notification')
    }

    const newNotif = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      userId,
      type: type || 'general',
      title,
      message,
      link: link || '',
      read: false,
      createdAt: new Date().toISOString(),
      metadata,
    }

    if (isDatabaseConnected()) {
      if (session) {
        return Notification.create([newNotif], { session }).then((docs) => docs[0])
      }
      Notification.create(newNotif).catch(() => {})
      return newNotif
    }

    const all = readData()
    all.unshift(newNotif)
    writeData(all)
    return newNotif
  },

  /**
   * Delete all notifications belonging to a specific user permanently
   */
  deleteUserNotifications(userId) {
    if (!userId) return 0
    const all = readData()
    const remaining = all.filter((n) => n.userId !== userId)
    const removedCount = all.length - remaining.length
    if (removedCount > 0) {
      writeData(remaining)
    }

    if (isDatabaseConnected()) {
      Notification.deleteMany({ userId }).catch(() => {})
    }

    return removedCount
  },

  /**
   * Clear all or reset for tests
   */
  reset() {
    writeData(INITIAL_NOTIFICATIONS)
  },
}
