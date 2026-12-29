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

// CSRF Token Mint Endpoint
router.get('/csrf-token', getCsrfTokenHandler)

// Public Auth & Token Endpoints
router.post('/register', register)
router.post('/login', login)
router.post('/refresh', refreshLimiter, refresh)
router.post('/logout', logout)

// Password Reset Endpoints
router.post('/forgot-password', passwordRecoveryLimiter, forgotPassword)
router.post('/reset-password', passwordRecoveryLimiter, resetPassword)

// Email Verification Endpoints
router.post('/verify-email', verificationLimiter, verifyEmail)
router.post('/resend-verification', verificationLimiter, authenticateToken, resendVerification)

// Authenticated Session Management Endpoints
router.get('/me', authenticateToken, getCurrentUser)
router.post('/logout-all', authenticateToken, logoutAll)
router.get('/sessions', authenticateToken, getSessions)
router.delete('/sessions', authenticateToken, revokeOtherSessions)
router.delete('/sessions/:id', authenticateToken, revokeSession)

// Permanent Account Deletion
router.delete('/account', deleteAccountLimiter, authenticateToken, deleteAccount)

// Role Authorization Verification Endpoints
router.get('/student-only', authenticateToken, requireRole('student'), (req, res) => {
  res.json({
    success: true,
    message: `Access granted to student workspace for ${req.user.fullName}`,
    user: req.user,
  })
})

router.get('/recruiter-only', authenticateToken, requireRole('recruiter'), (req, res) => {
  res.json({
    success: true,
    message: `Access granted to recruiter workspace for ${req.user.fullName} (${req.user.companyName})`,
    user: req.user,
  })
})

router.get('/admin-only', authenticateToken, requireRole('admin'), (req, res) => {
  res.json({
    success: true,
    message: `Access granted to admin workspace for ${req.user.fullName}`,
    user: req.user,
  })
})

export default router
