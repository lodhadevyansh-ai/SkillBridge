import { generateOpaqueToken, timingSafeEqualStrings } from '../config/jwt.js'

export const CSRF_COOKIE_NAME = 'skillbridge_csrf'
export const CSRF_HEADER_NAME = 'x-csrf-token'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

const EXEMPT_PUBLIC_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/verify-email',
  '/api/auth/csrf-token',
])

export function getCsrfCookieOptions() {
  return {
    httpOnly: false, // Must be readable by frontend JS for double-submit header
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  }
}

/**
 * Issue a CSRF cookie if one is not already present on the client.
 */
export function ensureCsrfCookie(req, res, next) {
  if (!req.cookies?.[CSRF_COOKIE_NAME]) {
    const token = generateOpaqueToken(32)
    res.cookie(CSRF_COOKIE_NAME, token, getCsrfCookieOptions())
    req.csrfToken = token
  } else {
    req.csrfToken = req.cookies[CSRF_COOKIE_NAME]
  }
  next()
}

/**
 * Endpoint handler to explicitly mint/return the double-submit CSRF token.
 */
export function getCsrfTokenHandler(req, res) {
  let token = req.cookies?.[CSRF_COOKIE_NAME]
  if (!token) {
    token = generateOpaqueToken(32)
    res.cookie(CSRF_COOKIE_NAME, token, getCsrfCookieOptions())
  }
  return res.status(200).json({
    success: true,
    csrfToken: token,
  })
}

/**
 * Double-submit CSRF protection middleware for cookie-authenticated mutations.
 * - Leaves GET, HEAD, OPTIONS unaffected.
 * - Leaves requests authenticated exclusively via Bearer token unaffected (except refresh cookie endpoint).
 * - Protects POST, PUT, PATCH, DELETE requests that rely on auth cookies (token / refreshToken).
 */
export function verifyCsrf(req, res, next) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next()
  }

  const normalizedPath = (req.originalUrl || req.path || '').split('?')[0]
  if (EXEMPT_PUBLIC_PATHS.has(normalizedPath)) {
    return next()
  }

  const hasBearerHeader =
    typeof req.headers.authorization === 'string' &&
    req.headers.authorization.startsWith('Bearer ')
  const hasAuthCookie = Boolean(req.cookies?.token)
  const hasRefreshCookie = Boolean(req.cookies?.refreshToken)
  const isRefreshEndpoint = normalizedPath === '/api/auth/refresh'

  // Bearer-only requests (not relying on auth/refresh cookies) do not require CSRF
  if (hasBearerHeader && !isRefreshEndpoint) {
    return next()
  }

  // Only enforce CSRF when cookie authentication or refresh cookie is active
  if (!hasAuthCookie && !hasRefreshCookie) {
    return next()
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME]
  const headerToken = req.headers[CSRF_HEADER_NAME]

  if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_MISSING',
      message: 'CSRF token missing. Please refresh the page and try again.',
    })
  }

  if (!timingSafeEqualStrings(cookieToken, headerToken)) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_MISMATCH',
      message: 'Invalid CSRF token. Request rejected for security.',
    })
  }

  return next()
}
