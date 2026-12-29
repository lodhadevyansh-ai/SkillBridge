import bcrypt from 'bcryptjs'
import {
  registerSchema,
  loginSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../validators/auth.validator.js'
import { userStore } from '../db/userStore.js'
import { studentStore } from '../db/studentStore.js'
import { recruiterStore } from '../db/recruiterStore.js'
import { notificationStore } from '../db/notificationStore.js'
import {
  signAccessToken,
  generateOpaqueToken,
  hashToken,
  REFRESH_TOKEN_TTL_MS,
  PASSWORD_RESET_TTL_MS,
  EMAIL_VERIFICATION_TTL_MS,
} from '../config/jwt.js'
import { env } from '../config/env.js'
import { emailService } from '../services/emailService.js'
import { tokenBlacklist } from '../services/tokenBlacklist.js'
import { sessionService } from '../services/sessionService.js'
import { auditLogger } from '../services/auditLogger.js'
import { cloudinaryService } from '../services/cloudinaryService.js'
import { isDatabaseConnected } from '../config/database.js'
import { runInTransaction } from '../utils/withTransaction.js'
import {
  User,
  StudentProfile,
  RecruiterProfile,
  Job,
  Application,
  Notification,
  RefreshToken,
} from '../models/index.js'
import { APPLICATION_STATUS } from '../constants/applicationStatus.js'
import { CSRF_COOKIE_NAME, getCsrfCookieOptions } from '../middleware/csrf.middleware.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

const ACCESS_COOKIE_MAX_AGE_MS = 15 * 60 * 1000 // 15 minutes

const ACCESS_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: ACCESS_COOKIE_MAX_AGE_MS,
}

const CLEAR_ACCESS_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
}

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/api/auth/refresh',
  maxAge: REFRESH_TOKEN_TTL_MS,
}

const CLEAR_REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/api/auth/refresh',
}

function getFrontendBaseUrl() {
  const configured = (process.env.FRONTEND_URL || env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '')
  return configured || 'http://localhost:5173'
}

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie('token', accessToken, ACCESS_COOKIE_OPTIONS)
  if (refreshToken) {
    res.cookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS)
  }
  // Ensure readable double-submit CSRF cookie is present for cookie-authenticated mutations
  const csrfToken = generateOpaqueToken(32)
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions())
}

function clearAuthCookies(res) {
  res.clearCookie('token', CLEAR_ACCESS_COOKIE_OPTIONS)
  res.clearCookie('refreshToken', CLEAR_REFRESH_COOKIE_OPTIONS)
}

export const register = asyncHandler(async (req, res) => {
  const validationResult = registerSchema.safeParse(req.body)
  if (!validationResult.success) {
    const issues = validationResult.error.issues || validationResult.error.errors || []
    const errors = issues.map((err) => ({
      field: err.path.join('.'),
      message: err.message,
    }))
    return res.status(400).json({
      success: false,
      message: errors[0]?.message || 'Validation failed',
      errors,
    })
  }

  const { fullName, email, password, role, companyName } = validationResult.data

  const existingUser = await userStore.findByEmail(email)
  if (existingUser) {
    return res.status(409).json({
      success: false,
      message: 'An account with this email address is already registered. Please sign in.',
    })
  }

  const salt = await bcrypt.genSalt(12)
  const passwordHash = await bcrypt.hash(password, salt)

  // Generate 24h single-use email verification token (store SHA-256 hash only)
  const rawVerificationToken = generateOpaqueToken(32)
  const emailVerificationTokenHash = hashToken(rawVerificationToken)
  const emailVerificationExpiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS)

  let newUser
  try {
    newUser = await userStore.createUser({
      fullName,
      email,
      passwordHash,
      role,
      companyName,
    })
  } catch (err) {
    if (err.code === 11000 || (err.name === 'MongoServerError' && err.code === 11000)) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address is already registered. Please sign in.',
      })
    }
    throw err
  }

  // Persist verification token hash & initial unverified status
  await userStore.updateUser(newUser.id, {
    isVerified: false,
    emailVerifiedAt: null,
    emailVerificationTokenHash,
    emailVerificationExpiresAt,
    lastLoginAt: new Date(),
  })

  const sanitizedUser = userStore.sanitizeUser({
    ...newUser,
    isVerified: false,
    emailVerifiedAt: null,
  })

  // Issue 15m access JWT + 7d rotating refresh session
  const token = signAccessToken({
    id: sanitizedUser.id,
    email: sanitizedUser.email,
    role: sanitizedUser.role,
  })

  const { rawToken: refreshToken } = await sessionService.createSession({
    userId: sanitizedUser.id,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  })

  setAuthCookies(res, token, refreshToken)

  auditLogger.log({
    actorId: sanitizedUser.id,
    actorRole: sanitizedUser.role,
    action: 'USER_REGISTERED',
    targetType: 'user',
    targetId: sanitizedUser.id,
    ipAddress: req.ip,
    metadata: { role: sanitizedUser.role, email: sanitizedUser.email },
  })

  const verifyUrl = `${getFrontendBaseUrl()}/verify-email/${rawVerificationToken}`

  emailService
    .sendRegistrationConfirmation({
      name: sanitizedUser.fullName,
      email: sanitizedUser.email,
      role: sanitizedUser.role,
    })
    .catch((err) => console.warn('Could not dispatch registration email:', err.message))

  emailService
    .sendEmailVerificationEmail({
      name: sanitizedUser.fullName,
      email: sanitizedUser.email,
      verifyUrl,
      expiresInHours: 24,
    })
    .catch((err) => console.warn('Could not dispatch email verification:', err.message))

  return res.status(201).json({
    success: true,
    message: 'Account created successfully! Welcome to SkillBridge.',
    token,
    user: sanitizedUser,
  })
})

export const login = asyncHandler(async (req, res) => {
  const validationResult = loginSchema.safeParse(req.body)
  if (!validationResult.success) {
    const issues = validationResult.error.issues || validationResult.error.errors || []
    const errors = issues.map((err) => ({
      field: err.path.join('.'),
      message: err.message,
    }))
    return res.status(400).json({
      success: false,
      message: errors[0]?.message || 'Validation failed',
      errors,
    })
  }

  const { email, password, role } = validationResult.data

  const user = await userStore.findByEmail(email)
  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'Account does not exist.',
    })
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
  if (!isPasswordValid) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password. Please verify your credentials.',
    })
  }

  if (user.isArchived || user.deletedAt) {
    return res.status(401).json({
      success: false,
      code: 'ACCOUNT_DELETED',
      message: 'Account does not exist.',
    })
  }

  if (user.status === 'Suspended') {
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_SUSPENDED',
      message: `Your account has been suspended: ${user.suspensionReason || 'Violation of platform terms'}. Please contact administrator support.`,
    })
  }

  if (role && user.role !== role && user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: `This account is registered as a ${user.role}. Please switch to the ${user.role} tab to sign in.`,
    })
  }

  try {
    await userStore.updateUser(user.id, { lastLoginAt: new Date() })
  } catch {
    // ignore non-critical lastLoginAt update failure
  }

  const sanitizedUser = userStore.sanitizeUser(user)

  // Issue 15m access JWT + 7d rotating refresh session
  const token = signAccessToken({
    id: sanitizedUser.id,
    email: sanitizedUser.email,
    role: sanitizedUser.role,
  })

  const { rawToken: refreshToken } = await sessionService.createSession({
    userId: sanitizedUser.id,
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  })

  setAuthCookies(res, token, refreshToken)

  auditLogger.log({
    actorId: sanitizedUser.id,
    actorRole: sanitizedUser.role,
    action: 'USER_LOGIN',
    targetType: 'user',
    targetId: sanitizedUser.id,
    ipAddress: req.ip,
    metadata: { email: sanitizedUser.email },
  })

  return res.status(200).json({
    success: true,
    message: 'Welcome back to SkillBridge!',
    token,
    user: sanitizedUser,
  })
})

/**
 * POST /api/auth/refresh
 * Atomically rotates the HTTP-only refresh token cookie and issues a fresh 15m access token.
 * Detects token reuse and revokes the entire token family if a rotated/revoked token is replayed.
 */
export const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.refreshToken
  if (!rawRefreshToken) {
    clearAuthCookies(res)
    return res.status(401).json({
      success: false,
      code: 'MISSING_REFRESH_TOKEN',
      message: 'Refresh token missing. Please sign in again.',
    })
  }

  try {
    const rotated = await sessionService.rotateSession({
      rawToken: rawRefreshToken,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    })

    const user = await userStore.findById(rotated.userId)
    if (!user) {
      await sessionService.revokeByRawToken(rotated.rawToken)
      clearAuthCookies(res)
      return res.status(401).json({
        success: false,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Account associated with this session no longer exists.',
      })
    }

    if (user.isArchived || user.deletedAt) {
    return res.status(401).json({
      success: false,
      code: 'ACCOUNT_DELETED',
      message: 'Account does not exist.',
    })
  }

  if (user.status === 'Suspended') {
      await sessionService.revokeAllUserSessions(user.id)
      clearAuthCookies(res)
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended. Please contact administrator support.',
      })
    }

    const sanitizedUser = userStore.sanitizeUser(user)
    const accessToken = signAccessToken({
      id: sanitizedUser.id,
      email: sanitizedUser.email,
      role: sanitizedUser.role,
    })

    setAuthCookies(res, accessToken, rotated.rawToken)

    return res.status(200).json({
      success: true,
      token: accessToken,
      user: sanitizedUser,
    })
  } catch (err) {
    clearAuthCookies(res)
    if (err.code === 'REFRESH_TOKEN_REUSE_DETECTED') {
      auditLogger.log({
        actorId: 'security_monitor',
        actorRole: 'system',
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        targetType: 'session',
        ipAddress: req.ip,
      })
    }
    throw err
  }
})

export function getCurrentUser(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user,
  })
}

export const logout = asyncHandler(async (req, res) => {
  let token = req.token
  if (!token) {
    const authHeader = req.headers.authorization
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7)
    } else if (req.cookies?.token) {
      token = req.cookies.token
    }
  }

  if (token) {
    await tokenBlacklist.invalidate(token)
  }

  if (req.cookies?.refreshToken) {
    await sessionService.revokeByRawToken(req.cookies.refreshToken)
  }

  clearAuthCookies(res)

  if (req.user?.id) {
    auditLogger.log({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'USER_LOGOUT',
      targetType: 'user',
      targetId: req.user.id,
      ipAddress: req.ip,
    })
  }

  return res.status(200).json({
    success: true,
    message: 'Signed out successfully. Session has been invalidated.',
  })
})

/**
 * POST /api/auth/logout-all
 * Revokes all active refresh sessions across all devices and persistently invalidates the current access token.
 */
export const logoutAll = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  await sessionService.revokeAllUserSessions(req.user.id)

  if (req.token) {
    await tokenBlacklist.invalidate(req.token)
  }

  clearAuthCookies(res)

  auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'USER_LOGOUT_ALL_DEVICES',
    targetType: 'session',
    targetId: req.user.id,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    message: 'Signed out from all devices successfully.',
  })
})

/**
 * POST /api/auth/forgot-password
 * Constant-response password reset initiation preventing account enumeration.
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const validationResult = forgotPasswordSchema.safeParse(req.body)
  if (!validationResult.success) {
    const issues = validationResult.error.issues || validationResult.error.errors || []
    return res.status(400).json({
      success: false,
      message: issues[0]?.message || 'Please provide a valid email address.',
    })
  }

  const { email } = validationResult.data
  const genericMessage =
    'If an account exists for that email address, password reset instructions have been sent.'

  const user = await userStore.findByEmail(email)
  if (user && user.status !== 'Suspended') {
    const rawResetToken = generateOpaqueToken(32)
    const passwordResetTokenHash = hashToken(rawResetToken)
    const passwordResetExpiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS)

    await userStore.updateUser(user.id, {
      passwordResetTokenHash,
      passwordResetExpiresAt,
    })

    const resetUrl = `${getFrontendBaseUrl()}/reset-password/${rawResetToken}`
    emailService
      .sendPasswordResetEmail({
        name: user.fullName,
        email: user.email,
        resetUrl,
        expiresInMinutes: 60,
      })
      .catch((err) => console.warn('Could not dispatch password reset email:', err.message))

    auditLogger.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_RESET_REQUESTED',
      targetType: 'user',
      targetId: user.id,
      ipAddress: req.ip,
    })
  }

  return res.status(200).json({
    success: true,
    message: genericMessage,
  })
})

/**
 * POST /api/auth/reset-password
 * Validates single-use 1h reset token, updates password hash, invalidates token, and revokes all active sessions.
 */
export const resetPassword = asyncHandler(async (req, res) => {
  const validationResult = resetPasswordSchema.safeParse(req.body)
  if (!validationResult.success) {
    const issues = validationResult.error.issues || validationResult.error.errors || []
    return res.status(400).json({
      success: false,
      message: issues[0]?.message || 'Invalid password reset payload.',
    })
  }

  const { token: rawToken, password } = validationResult.data
  const tokenHash = hashToken(rawToken)

  const user = await userStore.findByPasswordResetTokenHash(tokenHash)
  if (!user || !user.passwordResetExpiresAt) {
    throw new AppError(
      'This password reset link is invalid or has already been used.',
      400,
      'INVALID_RESET_TOKEN'
    )
  }

  if (new Date(user.passwordResetExpiresAt).getTime() <= Date.now()) {
    await userStore.updateUser(user.id, {
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    })
    throw new AppError(
      'This password reset link has expired. Please request a new reset link.',
      400,
      'RESET_TOKEN_EXPIRED'
    )
  }

  const salt = await bcrypt.genSalt(12)
  const passwordHash = await bcrypt.hash(password, salt)

  await userStore.updateUser(user.id, {
    passwordHash,
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
  })

  // Revoke all active refresh sessions so stolen or old sessions cannot continue
  await sessionService.revokeAllUserSessions(user.id)
  clearAuthCookies(res)

  auditLogger.log({
    actorId: user.id,
    actorRole: user.role,
    action: 'PASSWORD_RESET_COMPLETED',
    targetType: 'user',
    targetId: user.id,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    message: 'Your password has been reset successfully. Please sign in with your new password.',
  })
})

/**
 * POST /api/auth/verify-email
 * Validates single-use 24h verification token and marks user as verified.
 */
export const verifyEmail = asyncHandler(async (req, res) => {
  const validationResult = verifyEmailSchema.safeParse(req.body)
  if (!validationResult.success) {
    const issues = validationResult.error.issues || validationResult.error.errors || []
    return res.status(400).json({
      success: false,
      message: issues[0]?.message || 'Invalid email verification token.',
    })
  }

  const tokenHash = hashToken(validationResult.data.token)
  const user = await userStore.findByEmailVerificationTokenHash(tokenHash)

  if (!user || !user.emailVerificationExpiresAt) {
    throw new AppError(
      'This email verification link is invalid or has already been used.',
      400,
      'INVALID_VERIFICATION_TOKEN'
    )
  }

  if (new Date(user.emailVerificationExpiresAt).getTime() <= Date.now()) {
    await userStore.updateUser(user.id, {
      emailVerificationTokenHash: null,
      emailVerificationExpiresAt: null,
    })
    throw new AppError(
      'This verification link has expired. Please request a new verification email.',
      400,
      'VERIFICATION_TOKEN_EXPIRED'
    )
  }

  const verifiedAt = new Date()
  await userStore.updateUser(user.id, {
    isVerified: true,
    emailVerifiedAt: verifiedAt,
    emailVerificationTokenHash: null,
    emailVerificationExpiresAt: null,
  })

  auditLogger.log({
    actorId: user.id,
    actorRole: user.role,
    action: 'EMAIL_VERIFIED',
    targetType: 'user',
    targetId: user.id,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    message: 'Your email address has been verified successfully!',
  })
})

/**
 * POST /api/auth/resend-verification
 * Generates a fresh 24h verification link for authenticated unverified accounts.
 */
export const resendVerification = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const user = await userStore.findById(req.user.id)
  if (!user) {
    throw new AppError('Account not found.', 404, 'RESOURCE_NOT_FOUND')
  }

  if (user.isVerified) {
    return res.status(200).json({
      success: true,
      alreadyVerified: true,
      message: 'Your email address is already verified.',
    })
  }

  const rawVerificationToken = generateOpaqueToken(32)
  const emailVerificationTokenHash = hashToken(rawVerificationToken)
  const emailVerificationExpiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS)

  await userStore.updateUser(user.id, {
    emailVerificationTokenHash,
    emailVerificationExpiresAt,
  })

  const verifyUrl = `${getFrontendBaseUrl()}/verify-email/${rawVerificationToken}`
  await emailService.sendEmailVerificationEmail({
    name: user.fullName,
    email: user.email,
    verifyUrl,
    expiresInHours: 24,
  })

  return res.status(200).json({
    success: true,
    message: 'A new verification email has been sent to your inbox.',
  })
})

/**
 * GET /api/auth/sessions
 * Lists active refresh sessions belonging strictly to the authenticated user.
 */
export const getSessions = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const sessions = await sessionService.listUserSessions(req.user.id, req.cookies?.refreshToken)
  return res.status(200).json({
    success: true,
    data: sessions,
  })
})

/**
 * DELETE /api/auth/sessions/:id
 * Revokes an individual session after verifying strict user ownership.
 */
export const revokeSession = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const result = await sessionService.revokeSessionById(req.user.id, req.params.id)

  auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'SESSION_REVOKED',
    targetType: 'session',
    targetId: req.params.id,
    ipAddress: req.ip,
  })

  return res.status(200).json({
    success: true,
    data: result,
    message: 'Session has been revoked successfully.',
  })
})

/**
 * DELETE /api/auth/sessions
 * Revokes all other active sessions for the authenticated user (keeping current session if cookie present).
 */
export const revokeOtherSessions = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }

  const result = await sessionService.revokeAllUserSessions(req.user.id, {
    exceptRawToken: req.cookies?.refreshToken || null,
  })

  auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'OTHER_SESSIONS_REVOKED',
    targetType: 'session',
    targetId: req.user.id,
    ipAddress: req.ip,
    metadata: { revokedCount: result.revokedCount },
  })

  return res.status(200).json({
    success: true,
    data: result,
    message: `Revoked ${result.revokedCount} other active session${result.revokedCount === 1 ? '' : 's'}.`,
  })
})

/**
 * Permanent Account Deletion Endpoint
 */
export const deleteAccount = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required to delete account.', 401, 'UNAUTHORIZED')
  }

  const validationResult = deleteAccountSchema.safeParse(req.body)
  if (!validationResult.success) {
    const issues = validationResult.error.issues || validationResult.error.errors || []
    const errors = issues.map((err) => ({
      field: err.path.join('.'),
      message: err.message,
    }))
    return res.status(400).json({
      success: false,
      message: errors[0]?.message || 'Invalid deletion confirmation payload',
      errors,
    })
  }

  const { password } = validationResult.data

  const user = await userStore.findById(req.user.id)
  if (!user) {
    throw new AppError('Account does not exist.', 404, 'RESOURCE_NOT_FOUND')
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
  if (!isPasswordValid) {
    throw new AppError('Incorrect password. Please try again.', 401, 'INVALID_CREDENTIALS')
  }

  if (user.role === 'admin') {
    const activeAdminsCount = await userStore.countActiveAdmins()
    if (activeAdminsCount <= 1) {
      return res.status(403).json({
        success: false,
        code: 'LAST_ADMIN_PROTECTED',
        message:
          'Cannot delete the last active administrator account. Transfer administrative privileges or retain at least one administrator.',
      })
    }
  }

  let cleanupFiles = { resumes: [], avatarUrl: user.avatarUrl || null }

  if (isDatabaseConnected()) {
    // Transactional multi-collection account deletion preserving historical analytics integrity
    await runInTransaction(
      async (session) => {
        if (user.role === 'student') {
          const profile = await StudentProfile.findOne({ userId: user.id }).session(session).lean()
          cleanupFiles.resumes = profile?.resumes || []
          if (profile?.avatarUrl) cleanupFiles.avatarUrl = profile.avatarUrl

          await StudentProfile.deleteOne({ userId: user.id }).session(session)
          await Application.deleteMany({ studentId: user.id }).session(session)
        } else if (user.role === 'recruiter') {
          const ownedJobs = await Job.find({ recruiterId: user.id }).select('id').session(session).lean()
          const ownedJobIds = ownedJobs.map((j) => j.id)
          await RecruiterProfile.deleteOne({ userId: user.id }).session(session)
          if (ownedJobIds.length > 0) {
            // Archive recruiter's jobs so historical applicant references remain valid
            await Job.updateMany(
              { recruiterId: user.id },
              { $set: { isArchived: true, deletedAt: new Date(), status: 'Closed' } }
            ).session(session)
            await Application.updateMany(
              { jobId: { $in: ownedJobIds } },
              { $set: { status: APPLICATION_STATUS.WITHDRAWN } }
            ).session(session)
          }
        }

        await Notification.deleteMany({ userId: user.id }).session(session)
        await RefreshToken.updateMany(
          { userId: user.id },
          { $set: { isRevoked: true, lastUsedAt: new Date() } }
        ).session(session)
        await User.deleteOne({ id: user.id }).session(session)
      },
      { operationName: 'deleteAccount' }
    )
  } else {
    if (user.role === 'student') {
      const studentCleanup = await studentStore.deleteStudentData(user.id, user.email)
      cleanupFiles.resumes = studentCleanup.resumes || []
      if (studentCleanup.avatarUrl) cleanupFiles.avatarUrl = studentCleanup.avatarUrl
    } else if (user.role === 'recruiter') {
      await recruiterStore.deleteRecruiterData(user.id)
    }

    notificationStore.deleteUserNotifications(user.id)
    await sessionService.revokeAllUserSessions(user.id)
    await userStore.deleteUser(user.id)
  }

  await cloudinaryService.cleanupUserFiles(user.id, cleanupFiles).catch((err) => {
    console.warn('Cloudinary file cleanup warning:', err.message)
  })

  let token = req.token
  if (!token) {
    const authHeader = req.headers.authorization
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7)
    } else if (req.cookies?.token) {
      token = req.cookies.token
    }
  }
  if (token) {
    await tokenBlacklist.invalidate(token)
  }

  clearAuthCookies(res)

  auditLogger.log({
    actorId: user.id,
    actorRole: user.role,
    action: 'USER_ACCOUNT_PERMANENTLY_DELETED',
    targetType: 'user',
    targetId: user.id,
    ipAddress: req.ip,
    metadata: {
      email: user.email,
      role: user.role,
      fullName: user.fullName,
    },
  })

  return res.status(200).json({
    success: true,
    message: 'Your SkillBridge account has been permanently deleted.',
  })
})
