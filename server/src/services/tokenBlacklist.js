import { RevokedToken } from '../models/RevokedToken.js'
import { isDatabaseConnected } from '../config/database.js'
import { decodeTokenUnsafe, hashToken } from '../config/jwt.js'

/**
 * Persistent Access Token Revocation Service
 * Stores revoked JWT identifiers (jti) in MongoDB RevokedToken with TTL expiry.
 * In non-production mode without MongoDB, uses an in-memory map for test execution.
 */
class TokenBlacklistService {
  constructor() {
    // Map<jti, expiresAtMs>
    this.memoryRevoked = new Map()
  }

  _extractJtiAndExpiry(tokenOrJti, explicitExpiresAt) {
    if (!tokenOrJti || typeof tokenOrJti !== 'string') return null

    // If full JWT (3 dot-separated segments), extract jti & exp
    if (tokenOrJti.split('.').length === 3) {
      const decoded = decodeTokenUnsafe(tokenOrJti)
      const jti = decoded?.jti || hashToken(tokenOrJti)
      const expiresAt =
        explicitExpiresAt ||
        (decoded?.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 15 * 60 * 1000))
      return { jti, expiresAt }
    }

    return {
      jti: tokenOrJti,
      expiresAt: explicitExpiresAt || new Date(Date.now() + 15 * 60 * 1000),
    }
  }

  /**
   * Persist revocation of a JWT (by token string or jti).
   */
  async invalidate(tokenOrJti, explicitExpiresAt = null) {
    const info = this._extractJtiAndExpiry(tokenOrJti, explicitExpiresAt)
    if (!info) return

    const { jti, expiresAt } = info
    this.memoryRevoked.set(jti, expiresAt.getTime())

    if (isDatabaseConnected()) {
      try {
        await RevokedToken.updateOne(
          { jti },
          { $setOnInsert: { jti, expiresAt, createdAt: new Date() } },
          { upsert: true }
        )
      } catch (err) {
        if (err.code !== 11000) {
          console.warn('[TokenBlacklist] Failed to persist revoked jti:', err.message)
        }
      }
    }
  }

  /**
   * Check whether a JWT (by token string or jti) has been revoked.
   */
  async isBlacklisted(tokenOrJti) {
    const info = this._extractJtiAndExpiry(tokenOrJti)
    if (!info) return false

    const { jti } = info
    const cachedExp = this.memoryRevoked.get(jti)
    if (cachedExp !== undefined) {
      if (cachedExp > Date.now()) {
        return true
      }
      this.memoryRevoked.delete(jti)
    }

    if (isDatabaseConnected()) {
      const record = await RevokedToken.findOne({ jti }).select('expiresAt').lean()
      if (record) {
        if (new Date(record.expiresAt).getTime() > Date.now()) {
          this.memoryRevoked.set(jti, new Date(record.expiresAt).getTime())
          return true
        }
      }
    }

    return false
  }

  /**
   * Clear in-memory cache only (used in tests to verify MongoDB persistence across restarts).
   */
  clearMemoryCache() {
    this.memoryRevoked.clear()
  }

  /**
   * Clear all entries (test teardown).
   */
  async clear() {
    this.memoryRevoked.clear()
    if (isDatabaseConnected()) {
      await RevokedToken.deleteMany({})
    }
  }
}

export const tokenBlacklist = new TokenBlacklistService()
