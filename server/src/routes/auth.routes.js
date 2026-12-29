import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import {
  register,
  login,
  refresh,
  getCurrentUser,
  logout,
  logoutAll,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
  getSessions,
  revokeSession,
  revokeOtherSessions,
  deleteAccount,
} from '../controllers/auth.controller.js'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { getCsrfTokenHandler } from '../middleware/csrf.middleware.js'

const router = Router()

const baseLimiterConfig = {
  standardHeaders: true,
  legacyHeaders: false,
  validate: {
    trustProxy: false,
    xForwardedForHeader: false,
  },
}

const deleteAccountLimiter = rateLimit({
  ...baseLimiterConfig,
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many account deletion attempts. Please try again in 15 minutes.',
  },
})

const refreshLimiter = rateLimit({
  ...baseLimiterConfig,
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many session refresh attempts. Please try again shortly.',
  },
})

const passwordRecoveryLimiter = rateLimit({
  ...baseLimiterConfig,
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many password recovery attempts. Please wait 15 minutes and try again.',
  },
})

const verificationLimiter = rateLimit({
  ...baseLimiterConfig,
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many verification requests. Please wait a few minutes and try again.',
  },
})

/**
 * @openapi
 * /api/auth/csrf-token:
 *   get:
 *     operationId: getCsrfToken
 *     tags: [Authentication]
 *     summary: Mint or retrieve the double-submit CSRF token
 *     description: Sets the readable `skillbridge_csrf` cookie if missing and returns the matching token to send in the `X-CSRF-Token` header for cookie-authenticated mutations.
 *     x-required-role: public
 *     security: []
 *     responses:
 *       '200':
 *         description: CSRF token issued.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CsrfTokenResponse'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
// CSRF Token Mint Endpoint
router.get('/csrf-token', getCsrfTokenHandler)

/**
 * @openapi
 * /api/auth/register:
 *   post:
 *     operationId: registerUser
 *     tags: [Authentication]
 *     summary: Register a new student or recruiter account
 *     description: Creates a new student or recruiter user in MongoDB, hashes password with bcryptjs, issues a 15m JWT access token plus 7d HTTP-only rotating refresh token cookie, and dispatches an email verification message. Rate limited to 60 requests / 15 min.
 *     x-required-role: public
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RegisterRequest'
 *     responses:
 *       '201':
 *         description: Account registered successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '409':
 *         $ref: '#/components/responses/Conflict'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 *       '500':
 *         $ref: '#/components/responses/InternalServerError'
 */
// Public Auth & Token Endpoints
router.post('/register', register)

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     operationId: loginUser
 *     tags: [Authentication]
 *     summary: Authenticate an existing user
 *     description: Validates credentials against MongoDB, rejects suspended or archived accounts, returns a 15m JWT access token, and sets HTTP-only `token` and `refreshToken` cookies. Rate limited to 60 requests / 15 min.
 *     x-required-role: public
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *     responses:
 *       '200':
 *         description: Authentication successful.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
router.post('/login', login)

/**
 * @openapi
 * /api/auth/refresh:
 *   post:
 *     operationId: refreshAccessToken
 *     tags: [Authentication]
 *     summary: Rotate refresh token and issue a new access token
 *     description: Reads the HTTP-only `refreshToken` cookie (`path=/api/auth/refresh`), validates it against MongoDB, atomically rotates it, and issues a new 15m access token and 7d refresh cookie. Reusing an already-rotated token revokes the entire token family. Requires `X-CSRF-Token` matching `skillbridge_csrf`. Rate limited to 60 requests / 15 min.
 *     x-required-role: public
 *     security:
 *       - refreshTokenCookie: []
 *         csrfTokenHeader: []
 *     responses:
 *       '200':
 *         description: Access token refreshed and refresh token rotated.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
router.post('/refresh', refreshLimiter, refresh)

/**
 * @openapi
 * /api/auth/logout:
 *   post:
 *     operationId: logoutUser
 *     tags: [Authentication]
 *     summary: Log out current session
 *     description: Revokes the active refresh token session in MongoDB, persists the current access token `jti` in `RevokedToken`, and clears authentication cookies.
 *     x-required-role: public
 *     security:
 *       - {}
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     responses:
 *       '200':
 *         description: Logged out successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 */
router.post('/logout', logout)

/**
 * @openapi
 * /api/auth/forgot-password:
 *   post:
 *     operationId: forgotPassword
 *     tags: [Authentication]
 *     summary: Request a password reset email
 *     description: Generates a single-use 32-byte reset token (stored as SHA-256 hash, 1h TTL) and dispatches a recovery link via email. Always returns a generic 200 response to prevent account enumeration. Rate limited to 20 requests / 15 min.
 *     x-required-role: public
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ForgotPasswordRequest'
 *     responses:
 *       '200':
 *         description: Generic confirmation message returned regardless of whether the email exists.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
// Password Reset Endpoints
router.post('/forgot-password', passwordRecoveryLimiter, forgotPassword)

/**
 * @openapi
 * /api/auth/reset-password:
 *   post:
 *     operationId: resetPassword
 *     tags: [Authentication]
 *     summary: Reset password using a single-use recovery token
 *     description: Verifies the hashed reset token, updates the user's bcrypt password hash, invalidates the reset token, and revokes all active refresh sessions. Rate limited to 20 requests / 15 min.
 *     x-required-role: public
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ResetPasswordRequest'
 *     responses:
 *       '200':
 *         description: Password updated and prior sessions revoked.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
router.post('/reset-password', passwordRecoveryLimiter, resetPassword)

/**
 * @openapi
 * /api/auth/verify-email:
 *   post:
 *     operationId: verifyEmail
 *     tags: [Authentication]
 *     summary: Verify user email address with single-use token
 *     description: Validates the 24h single-use verification token hash in MongoDB, marks `isVerified=true`, sets `emailVerifiedAt`, and clears the token. Rate limited to 20 requests / 15 min.
 *     x-required-role: public
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VerifyEmailRequest'
 *     responses:
 *       '200':
 *         description: Email verified successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
// Email Verification Endpoints
router.post('/verify-email', verificationLimiter, verifyEmail)

/**
 * @openapi
 * /api/auth/resend-verification:
 *   post:
 *     operationId: resendEmailVerification
 *     tags: [Authentication]
 *     summary: Resend email verification link
 *     description: Issues a fresh 24h single-use verification token and dispatches an email to the authenticated user. Rate limited to 20 requests / 15 min.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     responses:
 *       '200':
 *         description: Verification email dispatched (or account already verified).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
router.post('/resend-verification', verificationLimiter, authenticateToken, resendVerification)

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     operationId: getCurrentUser
 *     tags: [Authentication]
 *     summary: Retrieve authenticated user profile
 *     description: Returns the currently authenticated user's public account fields derived from the verified JWT/cookie.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Current user retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 user: { $ref: '#/components/schemas/User' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 */
// Authenticated Session Management Endpoints
router.get('/me', authenticateToken, getCurrentUser)

/**
 * @openapi
 * /api/auth/logout-all:
 *   post:
 *     operationId: logoutAllSessions
 *     tags: [Authentication]
 *     summary: Log out from all active devices
 *     description: Revokes all refresh token sessions belonging to the authenticated user, blacklists the current access token `jti`, and clears cookies.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     responses:
 *       '200':
 *         description: All sessions revoked.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.post('/logout-all', authenticateToken, logoutAll)

/**
 * @openapi
 * /api/auth/sessions:
 *   get:
 *     operationId: listActiveSessions
 *     tags: [Authentication]
 *     summary: List active login sessions for the current user
 *     description: Returns non-revoked, unexpired refresh sessions owned by the authenticated user without exposing token hashes.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Active sessions list.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 sessions:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/SessionInfo' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *   delete:
 *     operationId: revokeOtherSessions
 *     tags: [Authentication]
 *     summary: Revoke all other active sessions
 *     description: Revokes every active refresh session belonging to the authenticated user except the current session.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     responses:
 *       '200':
 *         description: Other sessions revoked.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/sessions', authenticateToken, getSessions)
router.delete('/sessions', authenticateToken, revokeOtherSessions)

/**
 * @openapi
 * /api/auth/sessions/{id}:
 *   delete:
 *     operationId: revokeSessionById
 *     tags: [Authentication]
 *     summary: Revoke a specific active session
 *     description: Revokes a single refresh session by ID. Enforces strict ownership so users can only revoke their own sessions.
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
 *         description: Session identifier.
 *     responses:
 *       '200':
 *         description: Session revoked.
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
router.delete('/sessions/:id', authenticateToken, revokeSession)

/**
 * @openapi
 * /api/auth/account:
 *   delete:
 *     operationId: deleteAccount
 *     tags: [Authentication]
 *     summary: Permanently delete the authenticated user account
 *     description: Verifies current password and explicit `"DELETE"` confirmation, then atomically removes/anonymizes user records across MongoDB collections and revokes all sessions inside a transaction. Rate limited to 15 requests / 15 min.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/DeleteAccountRequest'
 *     responses:
 *       '200':
 *         description: Account deleted permanently.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessageResponse'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '429':
 *         $ref: '#/components/responses/TooManyRequests'
 */
// Permanent Account Deletion
router.delete('/account', deleteAccountLimiter, authenticateToken, deleteAccount)

/**
 * @openapi
 * /api/auth/student-only:
 *   get:
 *     operationId: verifyStudentRoleAccess
 *     tags: [Authentication]
 *     summary: Verify student role authorization
 *     description: Role-guard verification endpoint accessible only to authenticated `student` accounts.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Student access verified.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 user: { $ref: '#/components/schemas/User' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
// Role Authorization Verification Endpoints
router.get('/student-only', authenticateToken, requireRole('student'), (req, res) => {
  res.json({
    success: true,
    message: `Access granted to student workspace for ${req.user.fullName}`,
    user: req.user,
  })
})

/**
 * @openapi
 * /api/auth/recruiter-only:
 *   get:
 *     operationId: verifyRecruiterRoleAccess
 *     tags: [Authentication]
 *     summary: Verify recruiter role authorization
 *     description: Role-guard verification endpoint accessible only to authenticated `recruiter` accounts.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Recruiter access verified.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 user: { $ref: '#/components/schemas/User' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/recruiter-only', authenticateToken, requireRole('recruiter'), (req, res) => {
  res.json({
    success: true,
    message: `Access granted to recruiter workspace for ${req.user.fullName} (${req.user.companyName})`,
    user: req.user,
  })
})

/**
 * @openapi
 * /api/auth/admin-only:
 *   get:
 *     operationId: verifyAdminRoleAccess
 *     tags: [Authentication]
 *     summary: Verify admin role authorization
 *     description: Role-guard verification endpoint accessible only to authenticated `admin` accounts.
 *     x-required-role: admin
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Admin access verified.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 user: { $ref: '#/components/schemas/User' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/admin-only', authenticateToken, requireRole('admin'), (req, res) => {
  res.json({
    success: true,
    message: `Access granted to admin workspace for ${req.user.fullName}`,
    user: req.user,
  })
})

export default router
