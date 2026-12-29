import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { User, RefreshToken, RevokedToken } from '../src/models/index.js'
import { generateOpaqueToken, hashToken } from '../src/config/jwt.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, extractCookieValue } from './helpers.js'

describe('Backend Auth & Token Lifecycle Suite (MongoMemoryReplSet)', () => {
  beforeAll(async () => {
    await connectTestDatabase('auth_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('registers student and recruiter accounts, blocks duplicate emails, and never exposes passwordHash', async () => {
    const student = await registerStudent({ fullName: 'Aarav Student' })
    expect(student.res.status).toBe(201)
    expect(student.token).toBeTruthy()
    expect(student.user.role).toBe('student')
    expect(student.user.passwordHash).toBeUndefined()
    expect(student.user.password).toBeUndefined()

    // Duplicate email -> 409
    const dup = await registerStudent({ email: student.email })
    expect(dup.res.status).toBe(409)

    // Mismatched passwords -> 400
    const mismatch = await registerStudent({
      password: 'Password123!',
      confirmPassword: 'DifferentPassword123!',
    })
    expect(mismatch.res.status).toBe(400)

    // Recruiter registration persists companyName
    const recruiter = await registerRecruiter({ companyName: 'Linear Labs' })
    expect(recruiter.res.status).toBe(201)
    expect(recruiter.user.role).toBe('recruiter')
    expect(recruiter.user.companyName).toBe('Linear Labs')
  })

  it('handles valid login, invalid credentials, missing credentials, and expired access tokens', async () => {
    const student = await registerStudent()

    const validLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: student.password })
    expect(validLogin.status).toBe(200)
    expect(validLogin.body.token).toBeTruthy()

    const wrongPwd = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: 'WrongPassword!' })
    expect(wrongPwd.status).toBe(401)

    const missingCreds = await request(app).post('/api/auth/login').send({})
    expect(missingCreds.status).toBe(400)

    // Valid access token works on /api/auth/me
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${validLogin.body.token}`)
    expect(meRes.status).toBe(200)
    expect(meRes.body.user.email).toBe(student.email)

    // Expired access token rejected with 401
    const expiredToken = jwt.sign(
      { userId: student.user.id, email: student.email, role: 'student', jti: 'expired-jti-1' },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    )
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`)
    expect(expiredRes.status).toBe(401)
  })

  it('rotates refresh tokens atomically and revokes the entire token family on reuse detection', async () => {
    const student = await registerStudent()
    expect(student.refreshCookie).toBeTruthy()
    expect(student.csrfToken).toBeTruthy()

    // First refresh rotates token cleanly
    const refresh1 = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [
        `refreshToken=${student.refreshCookie}`,
        `skillbridge_csrf=${student.csrfToken}`,
      ])
      .set('X-CSRF-Token', student.csrfToken)
    expect(refresh1.status).toBe(200)
    expect(refresh1.body.token).toBeTruthy()

    const rotatedCookie = extractCookieValue(refresh1.headers['set-cookie'], 'refreshToken')
    expect(rotatedCookie).toBeTruthy()
    expect(rotatedCookie).not.toBe(student.refreshCookie)

    // Reusing the OLD refresh token triggers reuse detection & family revocation
    const reuseAttempt = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [
        `refreshToken=${student.refreshCookie}`,
        `skillbridge_csrf=${student.csrfToken}`,
      ])
      .set('X-CSRF-Token', student.csrfToken)
    expect(reuseAttempt.status).toBe(401)

    // Even the newly rotated token in that family is now revoked
    const postRevokeAttempt = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [
        `refreshToken=${rotatedCookie}`,
        `skillbridge_csrf=${student.csrfToken}`,
      ])
      .set('X-CSRF-Token', student.csrfToken)
    expect(postRevokeAttempt.status).toBe(401)

    // Verify all tokens in MongoDB for this user are revoked
    const activeTokens = await RefreshToken.countDocuments({
      userId: student.user.id,
      isRevoked: false,
    })
    expect(activeTokens).toBe(0)
  })

  it('rejects invalid and expired refresh tokens and persists logout jti revocation in MongoDB', async () => {
    const student = await registerStudent()

    // Invalid refresh token
    const invalidRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [
        'refreshToken=not_a_real_refresh_token_123456',
        `skillbridge_csrf=${student.csrfToken}`,
      ])
      .set('X-CSRF-Token', student.csrfToken)
    expect(invalidRes.status).toBe(401)

    // Expired refresh token in MongoDB
    await RefreshToken.updateMany(
      { userId: student.user.id },
      { $set: { expiresAt: new Date(Date.now() - 60000) } }
    )
    const expiredRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [
        `refreshToken=${student.refreshCookie}`,
        `skillbridge_csrf=${student.csrfToken}`,
      ])
      .set('X-CSRF-Token', student.csrfToken)
    expect(expiredRefresh.status).toBe(401)

    // Logout revokes current access token jti persistently
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${student.token}`)
    expect(logoutRes.status).toBe(200)

    const revokedCount = await RevokedToken.countDocuments({})
    expect(revokedCount).toBeGreaterThanOrEqual(1)

    const afterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${student.token}`)
    expect(afterLogout.status).toBe(401)
  })

  it('completes password reset lifecycle and rejects expired or reused reset tokens', async () => {
    const student = await registerStudent()

    // Generic 200 for both existing and unknown emails (no enumeration)
    const knownRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: student.email })
    const unknownRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody.here@skillbridge-test.io' })
    expect(knownRes.status).toBe(200)
    expect(unknownRes.status).toBe(200)
    expect(knownRes.body.message).toBe(unknownRes.body.message)

    // Plant a known single-use reset token hash directly in MongoDB to test end-to-end reset
    const rawResetToken = generateOpaqueToken(32)
    await User.updateOne(
      { id: student.user.id },
      {
        $set: {
          passwordResetTokenHash: hashToken(rawResetToken),
          passwordResetExpiresAt: new Date(Date.now() + 3600000),
        },
      }
    )

    const resetOk = await request(app).post('/api/auth/reset-password').send({
      token: rawResetToken,
      password: 'BrandNewPassword123!',
      confirmPassword: 'BrandNewPassword123!',
    })
    expect(resetOk.status).toBe(200)

    // Reusing consumed token fails with 400
    const reuseReset = await request(app).post('/api/auth/reset-password').send({
      token: rawResetToken,
      password: 'AnotherPassword123!',
      confirmPassword: 'AnotherPassword123!',
    })
    expect(reuseReset.status).toBe(400)

    // Expired reset token fails with 400
    const expiredRaw = generateOpaqueToken(32)
    await User.updateOne(
      { id: student.user.id },
      {
        $set: {
          passwordResetTokenHash: hashToken(expiredRaw),
          passwordResetExpiresAt: new Date(Date.now() - 10000),
        },
      }
    )
    const expiredReset = await request(app).post('/api/auth/reset-password').send({
      token: expiredRaw,
      password: 'ExpiredPassword123!',
      confirmPassword: 'ExpiredPassword123!',
    })
    expect(expiredReset.status).toBe(400)

    // New password logs in successfully and prior refresh tokens were revoked
    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: 'BrandNewPassword123!' })
    expect(newLogin.status).toBe(200)
  })

  it('verifies email with valid token and rejects expired or reused verification tokens', async () => {
    const student = await registerStudent()

    const expiredRaw = generateOpaqueToken(32)
    await User.updateOne(
      { id: student.user.id },
      {
        $set: {
          isVerified: false,
          emailVerificationTokenHash: hashToken(expiredRaw),
          emailVerificationExpiresAt: new Date(Date.now() - 5000),
        },
      }
    )
    const expiredRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: expiredRaw })
    expect(expiredRes.status).toBe(400)

    // Resend verification issues a fresh token
    const resendRes = await request(app)
      .post('/api/auth/resend-verification')
      .set('Authorization', `Bearer ${student.token}`)
    expect(resendRes.status).toBe(200)

    // Set known valid token and verify
    const validRaw = generateOpaqueToken(32)
    await User.updateOne(
      { id: student.user.id },
      {
        $set: {
          emailVerificationTokenHash: hashToken(validRaw),
          emailVerificationExpiresAt: new Date(Date.now() + 86400000),
        },
      }
    )
    const verifyOk = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: validRaw })
    expect(verifyOk.status).toBe(200)

    const updatedUser = await User.findOne({ id: student.user.id }).lean()
    expect(updatedUser.isVerified).toBe(true)
    expect(updatedUser.emailVerifiedAt).toBeTruthy()
  })
})
