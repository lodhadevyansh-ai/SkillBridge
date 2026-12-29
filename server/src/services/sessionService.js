import crypto from 'crypto'
import { RefreshToken } from '../models/RefreshToken.js'
import { isDatabaseConnected, assertProductionDatabase } from '../config/database.js'
import {
  REFRESH_TOKEN_TTL_MS,
  generateOpaqueToken,
  hashToken,
} from '../config/jwt.js'
import { AppError } from '../utils/AppError.js'

// Non-production in-memory session store strictly for local/CI tests without MONGODB_URI
const memorySessions = new Map() // tokenHash -> sessionRecord

function parseDeviceSummary(userAgent = '') {
  const ua = String(userAgent || '')
  let browser = 'Unknown Browser'
  if (ua.includes('Edg/')) browser = 'Microsoft Edge'
  else if (ua.includes('Chrome/')) browser = 'Google Chrome'
  else if (ua.includes('Firefox/')) browser = 'Mozilla Firefox'
  else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browser = 'Apple Safari'
  else if (ua.toLowerCase().includes('node') || ua.toLowerCase().includes('superagent')) browser = 'API Client'

  let os = 'Unknown OS'
  if (ua.includes('Windows')) os = 'Windows'
  else if (ua.includes('Mac OS X') || ua.includes('Macintosh')) os = 'macOS'
  else if (ua.includes('Android')) os = 'Android'
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS'
  else if (ua.includes('Linux')) os = 'Linux'

  return `${browser} on ${os}`
}

function sanitizeSession(record, currentTokenHash = null) {
  return {
    id: record.id,
    deviceSummary: parseDeviceSummary(record.userAgent),
    userAgent: record.userAgent || 'Unknown Device',
    ipAddress: record.ipAddress || null,
    createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : null,
    lastUsedAt: record.lastUsedAt ? new Date(record.lastUsedAt).toISOString() : null,
    expiresAt: record.expiresAt ? new Date(record.expiresAt).toISOString() : null,
    isCurrent: Boolean(currentTokenHash && record.tokenHash === currentTokenHash),
  }
}

export const sessionService = {
  /**
   * Create a new refresh token session (stores only SHA-256 hash in MongoDB).
   */
  async createSession({ userId, userAgent = 'Unknown Device', ipAddress = null, familyId = null }) {
    assertProductionDatabase()

    const rawToken = generateOpaqueToken(32)
    const tokenHash = hashToken(rawToken)
    const now = new Date()
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS)
    const sessionRecord = {
      id: `sess_${crypto.randomUUID()}`,
      userId,
      tokenHash,
      familyId: familyId || `fam_${crypto.randomUUID()}`,
      userAgent: String(userAgent || 'Unknown Device').slice(0, 300),
      ipAddress: ipAddress || null,
      isRevoked: false,
      replacedByHash: null,
      expiresAt,
      lastUsedAt: now,
      createdAt: now,
    }

    if (isDatabaseConnected()) {
      await RefreshToken.create(sessionRecord)
    } else {
      memorySessions.set(tokenHash, sessionRecord)
    }

    return {
      rawToken,
      session: sanitizeSession(sessionRecord, tokenHash),
    }
  },

  /**
   * Atomically rotate a refresh token.
   * If an already-revoked/rotated token is presented, revokes the ENTIRE token family (reuse detection).
   */
  async rotateSession({ rawToken, userAgent = 'Unknown Device', ipAddress = null }) {
    assertProductionDatabase()

    if (!rawToken || typeof rawToken !== 'string') {
      throw new AppError('Refresh token is required.', 401, 'MISSING_REFRESH_TOKEN')
    }

    const tokenHash = hashToken(rawToken)
    const now = new Date()

    if (isDatabaseConnected()) {
      const existing = await RefreshToken.findOne({ tokenHash }).lean()
      if (!existing) {
        throw new AppError('Invalid refresh token. Please sign in again.', 401, 'INVALID_REFRESH_TOKEN')
      }

      // Reuse detection: token was already revoked or rotated -> revoke ENTIRE token family
      if (existing.isRevoked) {
        await RefreshToken.updateMany(
          { familyId: existing.familyId },
          { $set: { isRevoked: true, lastUsedAt: now } }
        )
        throw new AppError(
          'Refresh token reuse detected. All sessions in this login family have been revoked for security.',
          401,
          'REFRESH_TOKEN_REUSE_DETECTED'
        )
      }

      if (new Date(existing.expiresAt).getTime() <= now.getTime()) {
        await RefreshToken.updateOne({ tokenHash }, { $set: { isRevoked: true } })
        throw new AppError('Refresh token has expired. Please sign in again.', 401, 'REFRESH_TOKEN_EXPIRED')
      }

      const nextRawToken = generateOpaqueToken(32)
      const nextTokenHash = hashToken(nextRawToken)

      // Atomic conditional update prevents concurrent race conditions from issuing two valid descendants
      const rotated = await RefreshToken.findOneAndUpdate(
        { tokenHash, isRevoked: false },
        { $set: { isRevoked: true, replacedByHash: nextTokenHash, lastUsedAt: now } },
        { new: false }
      )

      if (!rotated) {
        // Another concurrent request just rotated this token -> revoke family for safety
        await RefreshToken.updateMany(
          { familyId: existing.familyId },
          { $set: { isRevoked: true, lastUsedAt: now } }
        )
        throw new AppError(
          'Refresh token reuse detected. Please sign in again.',
          401,
          'REFRESH_TOKEN_REUSE_DETECTED'
        )
      }

      const nextExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS)
      const nextSession = await RefreshToken.create({
        id: `sess_${crypto.randomUUID()}`,
        userId: existing.userId,
        tokenHash: nextTokenHash,
        familyId: existing.familyId,
        userAgent: String(userAgent || existing.userAgent || 'Unknown Device').slice(0, 300),
        ipAddress: ipAddress || existing.ipAddress || null,
        isRevoked: false,
        replacedByHash: null,
        expiresAt: nextExpiresAt,
        lastUsedAt: now,
        createdAt: now,
      })

      return {
        userId: existing.userId,
        rawToken: nextRawToken,
        session: sanitizeSession(nextSession.toObject(), nextTokenHash),
      }
    }

    // Non-production in-memory rotation with full reuse detection
    const existing = memorySessions.get(tokenHash)
    if (!existing) {
      throw new AppError('Invalid refresh token. Please sign in again.', 401, 'INVALID_REFRESH_TOKEN')
    }

    if (existing.isRevoked) {
      for (const rec of memorySessions.values()) {
        if (rec.familyId === existing.familyId) {
          rec.isRevoked = true
          rec.lastUsedAt = now
        }
      }
      throw new AppError(
        'Refresh token reuse detected. All sessions in this login family have been revoked for security.',
        401,
        'REFRESH_TOKEN_REUSE_DETECTED'
      )
    }

    if (new Date(existing.expiresAt).getTime() <= now.getTime()) {
      existing.isRevoked = true
      throw new AppError('Refresh token has expired. Please sign in again.', 401, 'REFRESH_TOKEN_EXPIRED')
    }

    const nextRawToken = generateOpaqueToken(32)
    const nextTokenHash = hashToken(nextRawToken)
    existing.isRevoked = true
    existing.replacedByHash = nextTokenHash
    existing.lastUsedAt = now

    const nextRecord = {
      id: `sess_${crypto.randomUUID()}`,
      userId: existing.userId,
      tokenHash: nextTokenHash,
      familyId: existing.familyId,
      userAgent: String(userAgent || existing.userAgent || 'Unknown Device').slice(0, 300),
      ipAddress: ipAddress || existing.ipAddress || null,
      isRevoked: false,
      replacedByHash: null,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
      lastUsedAt: now,
      createdAt: now,
    }
    memorySessions.set(nextTokenHash, nextRecord)

    return {
      userId: existing.userId,
      rawToken: nextRawToken,
      session: sanitizeSession(nextRecord, nextTokenHash),
    }
  },

  /**
   * Revoke a single session by raw refresh token (used on logout).
   */
  async revokeByRawToken(rawToken) {
    if (!rawToken || typeof rawToken !== 'string') return
    const tokenHash = hashToken(rawToken)

    if (isDatabaseConnected()) {
      await RefreshToken.updateOne({ tokenHash }, { $set: { isRevoked: true, lastUsedAt: new Date() } })
      return
    }

    const existing = memorySessions.get(tokenHash)
    if (existing) {
      existing.isRevoked = true
      existing.lastUsedAt = new Date()
    }
  },

  /**
   * List active (non-revoked, non-expired) sessions belonging exclusively to userId.
   */
  async listUserSessions(userId, currentRawToken = null) {
    assertProductionDatabase()
    const currentHash = currentRawToken ? hashToken(currentRawToken) : null
    const now = new Date()

    if (isDatabaseConnected()) {
      const docs = await RefreshToken.find({
        userId,
        isRevoked: false,
        expiresAt: { $gt: now },
      })
        .sort({ lastUsedAt: -1 })
        .lean()
      return docs.map((d) => sanitizeSession(d, currentHash))
    }

    const results = []
    for (const rec of memorySessions.values()) {
      if (rec.userId === userId && !rec.isRevoked && new Date(rec.expiresAt).getTime() > now.getTime()) {
        results.push(sanitizeSession(rec, currentHash))
      }
    }
    return results.sort((a, b) => new Date(b.lastUsedAt) - new Date(a.lastUsedAt))
  },

  /**
   * Revoke a specific session by ID with strict ownership verification (IDOR protection).
   */
  async revokeSessionById(userId, sessionId) {
    assertProductionDatabase()

    if (isDatabaseConnected()) {
      const existing = await RefreshToken.findOne({ id: sessionId }).lean()
      if (!existing) {
        throw new AppError('Session not found.', 404, 'RESOURCE_NOT_FOUND')
      }
      if (existing.userId !== userId) {
        throw new AppError('Forbidden: You cannot revoke another user’s session.', 403, 'FORBIDDEN')
      }
      await RefreshToken.updateOne(
        { id: sessionId, userId },
        { $set: { isRevoked: true, lastUsedAt: new Date() } }
      )
      return { revokedSessionId: sessionId }
    }

    let found = null
    for (const rec of memorySessions.values()) {
      if (rec.id === sessionId) {
        found = rec
        break
      }
    }
    if (!found) {
      throw new AppError('Session not found.', 404, 'RESOURCE_NOT_FOUND')
    }
    if (found.userId !== userId) {
      throw new AppError('Forbidden: You cannot revoke another user’s session.', 403, 'FORBIDDEN')
    }
    found.isRevoked = true
    found.lastUsedAt = new Date()
    return { revokedSessionId: sessionId }
  },

  /**
   * Revoke all active sessions for a user (optionally keeping the current session active).
   */
  async revokeAllUserSessions(userId, { exceptRawToken = null } = {}) {
    assertProductionDatabase()
    const exceptHash = exceptRawToken ? hashToken(exceptRawToken) : null
    const now = new Date()

    if (isDatabaseConnected()) {
      const filter = { userId, isRevoked: false }
      if (exceptHash) {
        filter.tokenHash = { $ne: exceptHash }
      }
      const res = await RefreshToken.updateMany(filter, { $set: { isRevoked: true, lastUsedAt: now } })
      return { revokedCount: res.modifiedCount || 0 }
    }

    let count = 0
    for (const rec of memorySessions.values()) {
      if (rec.userId === userId && !rec.isRevoked && (!exceptHash || rec.tokenHash !== exceptHash)) {
        rec.isRevoked = true
        rec.lastUsedAt = now
        count++
      }
    }
    return { revokedCount: count }
  },

  /**
   * Test helper: directly expire a token in memory/MongoDB for automated expiry tests.
   */
  async _forceExpireTokenForTest(rawToken) {
    if (process.env.NODE_ENV === 'production') return
    const tokenHash = hashToken(rawToken)
    const past = new Date(Date.now() - 60 * 1000)
    if (isDatabaseConnected()) {
      await RefreshToken.updateOne({ tokenHash }, { $set: { expiresAt: past } })
    } else {
      const rec = memorySessions.get(tokenHash)
      if (rec) rec.expiresAt = past
    }
  },
}
