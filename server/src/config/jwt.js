import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import { env } from './env.js'

export const ACCESS_TOKEN_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m'
export const REFRESH_TOKEN_TTL_DAYS = 7
export const REFRESH_TOKEN_TTL_MS = REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000 // 1 hour
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

/**
 * Sign a short-lived (15m) JWT access token with unique jti claim.
 */
export function signAccessToken(payload, options = {}) {
  const jti = crypto.randomUUID()
  return jwt.sign(
    {
      id: payload.id,
      email: payload.email,
      role: payload.role,
      jti,
    },
    env.JWT_SECRET,
    {
      expiresIn: options.expiresIn || ACCESS_TOKEN_EXPIRES_IN,
    }
  )
}

/**
 * Backward-compatible alias for signAccessToken.
 */
export function signToken(payload, options = {}) {
  return signAccessToken(payload, options)
}

/**
 * Verify JWT signature, expiry, and claims.
 */
export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET)
}

/**
 * Decode JWT payload without verifying expiry (used for extracting jti/exp during logout).
 */
export function decodeTokenUnsafe(token) {
  return jwt.decode(token)
}

/**
 * Generate a cryptographically secure opaque random token (hex string).
 */
export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex')
}

/**
 * Compute SHA-256 hex hash of a raw token for safe persistence in MongoDB.
 */
export function hashToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return ''
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

/**
 * Timing-safe string comparison for CSRF and token equality checks.
 */
export function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}
