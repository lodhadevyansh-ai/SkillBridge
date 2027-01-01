import { AuditLog } from '../models/AuditLog.js'
import { isDatabaseConnected } from '../config/database.js'

class AuditLoggerService {
  constructor() {
    this.memoryLogs = []
  }

  /**
   * Record a security/administrative audit log (persists to MongoDB AuditLog; in-memory buffer for non-DB tests)
   */
  async log({ actorId, actorRole, action, targetType, targetId = null, ipAddress = null, metadata = {} }) {
    // Sanitize metadata to guarantee no password hashes or tokens are ever recorded
    const sanitizedMetadata = { ...metadata }
    delete sanitizedMetadata.password
    delete sanitizedMetadata.passwordHash
    delete sanitizedMetadata.token
    delete sanitizedMetadata.jwt
    delete sanitizedMetadata.secret

    const logEntry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`,
      timestamp: new Date().toISOString(),
      actorId,
      actorRole,
      action,
      targetType,
      targetId,
      ipAddress,
      metadata: sanitizedMetadata,
    }

    if (process.env.NODE_ENV !== 'production') {
      this.memoryLogs.unshift(logEntry)
      if (this.memoryLogs.length > 1000) {
        this.memoryLogs.length = 1000
      }
    }

    if (isDatabaseConnected()) {
      try {
        await AuditLog.create({
          id: logEntry.id,
          actorId: logEntry.actorId,
          actorRole: logEntry.actorRole,
          action: logEntry.action,
          targetType: logEntry.targetType,
          targetId: logEntry.targetId,
          ipAddress: logEntry.ipAddress,
          metadata: logEntry.metadata,
          timestamp: new Date(logEntry.timestamp),
        })
      } catch (err) {
        console.warn('⚠️ [AuditLogger] Failed to write log to MongoDB Atlas:', err.message)
      }
    }

    return logEntry
  }

  getLogs({ limit = 50, actorId, action } = {}) {
    let logs = [...this.memoryLogs]
    if (actorId) logs = logs.filter((l) => l.actorId === actorId)
    if (action) logs = logs.filter((l) => l.action === action)
    return logs.slice(0, limit)
  }
}

export const auditLogger = new AuditLoggerService()
