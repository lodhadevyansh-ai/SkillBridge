import { describe, it, expect, beforeAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { RefreshToken } from '../src/models/RefreshToken.js'
import { RevokedToken } from '../src/models/RevokedToken.js'
import {
  signAccessToken,
  verifyToken,
  hashToken,
  generateOpaqueToken,
} from '../src/config/jwt.js'
import { sessionService } from '../src/services/sessionService.js'
import { userStore } from '../src/db/userStore.js'

function extractCookie(setCookieHeaders = [], name) {
  for (const header of setCookieHeaders) {
    if (header.startsWith(`${name}=`)) {
      return header.split(';')[0].slice(name.length + 1)
    }
  }
  return null
}

function buildMinimalValidPdf() {
  return Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF')
}

function buildMinimalValidDocx() {
  // Valid PKZIP local file header + required OOXML entries [Content_Types].xml & word/document.xml
  const pkHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00])
  const entries = Buffer.from(
    '[Content_Types].xml<?xml version="1.0"?><Types></Types>word/document.xml<w:document/>',
    'latin1'
  )
  return Buffer.concat([pkHeader, entries])
}

function buildArbitraryZip() {
  const pkHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00])
  const entries = Buffer.from('random.txtHelloWorld', 'latin1')
  return Buffer.concat([pkHeader, entries])
}

function buildFakeExeDisguisedAsPdf() {
  // Windows PE executable magic bytes (MZ...)
  const mzHeader = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00])
  const body = Buffer.alloc(64, 0x41)
  return Buffer.concat([mzHeader, body])
}

describe('Phase 1.2 — Authentication & Security Hardening Suite', () => {
  let userAEmail
  let userBEmail
  let userAToken
  let userBToken
  let userACookies
  let userARefreshToken
  let userACsrfToken
  let userAId
  let userBId

  beforeAll(async () => {
    userAEmail = `sec.usera.${Date.now()}@skillbridge.io`
    userBEmail = `sec.userb.${Date.now()}@skillbridge.io`

    const resA = await request(app).post('/api/auth/register').send({
      fullName: 'Security User A',
      email: userAEmail,
      password: 'StrongPassword@123',
      confirmPassword: 'StrongPassword@123',
      role: 'student',
      terms: true,
    })
    expect(resA.status).toBe(201)
    userAToken = resA.body.token
    userAId = resA.body.user.id
    userACookies = resA.headers['set-cookie'] || []
    userARefreshToken = extractCookie(userACookies, 'refreshToken')
    userACsrfToken = extractCookie(userACookies, 'skillbridge_csrf')

    const resB = await request(app).post('/api/auth/register').send({
      fullName: 'Security User B',
      email: userBEmail,
      password: 'StrongPassword@456',
      confirmPassword: 'StrongPassword@456',
      role: 'student',
      terms: true,
    })
    expect(resB.status).toBe(201)
    userBToken = resB.body.token
    userBId = resB.body.user.id
  })

  // --------------------------------------------------------------------------
  // 1. SCHEMA & INDEX VERIFICATION
  // --------------------------------------------------------------------------
  describe('Security Model Schemas & TTL Indexes', () => {
    it('RefreshToken defines unique tokenHash, TTL on expiresAt, and userId+familyId index', () => {
      const indexes = RefreshToken.schema.indexes()
      expect(indexes.some(([f, opts]) => f.expiresAt === 1 && opts?.expireAfterSeconds === 0)).toBe(true)
      expect(indexes.some(([f]) => f.userId === 1 && f.familyId === 1)).toBe(true)
      expect(RefreshToken.schema.path('tokenHash').options.unique).toBe(true)
    })

    it('RevokedToken defines unique jti and TTL index on expiresAt', () => {
      const indexes = RevokedToken.schema.indexes()
      expect(indexes.some(([f, opts]) => f.expiresAt === 1 && opts?.expireAfterSeconds === 0)).toBe(true)
      expect(RevokedToken.schema.path('jti').options.unique).toBe(true)
    })
  })

  // --------------------------------------------------------------------------
  // 2. SHORT-LIVED ACCESS TOKENS, ROTATING REFRESH TOKENS & REUSE DETECTION
  // --------------------------------------------------------------------------
  describe('Short-Lived Access Tokens & Rotating Refresh Tokens', () => {
    it('issues 15-minute access JWT with jti and HttpOnly refreshToken cookie', () => {
      const decoded = verifyToken(userAToken)
      expect(decoded.id).toBe(userAId)
      expect(decoded.role).toBe('student')
      expect(decoded.jti).toBeDefined()
      // 15 minutes = 900 seconds
      expect(decoded.exp - decoded.iat).toBe(900)

      const refreshCookieHeader = userACookies.find((c) => c.startsWith('refreshToken='))
      expect(refreshCookieHeader).toBeDefined()
      expect(refreshCookieHeader).toContain('HttpOnly')
      expect(refreshCookieHeader).toContain('Path=/api/auth/refresh')
      expect(refreshCookieHeader).toContain('SameSite=Lax')
    })

    it('rejects expired access tokens with 401 TOKEN_EXPIRED', async () => {
      const expiredToken = signAccessToken(
        { id: userAId, email: userAEmail, role: 'student' },
        { expiresIn: '-1s' }
      )
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`)

      expect(res.status).toBe(401)
      expect(res.body.code).toBe('TOKEN_EXPIRED')
    })

    it('rotates refresh token atomically and detects reuse to revoke entire token family', async () => {
      // Login to start a fresh token family
      const loginRes = await request(app).post('/api/auth/login').send({
        email: userAEmail,
        password: 'StrongPassword@123',
      })
      expect(loginRes.status).toBe(200)
      const cookies1 = loginRes.headers['set-cookie'] || []
      const rt1 = extractCookie(cookies1, 'refreshToken')
      const csrf1 = extractCookie(cookies1, 'skillbridge_csrf')
      expect(rt1).toBeTruthy()
      expect(csrf1).toBeTruthy()

      // Rotate rt1 -> rt2
      const refresh1 = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`refreshToken=${rt1}`, `skillbridge_csrf=${csrf1}`])
        .set('X-CSRF-Token', csrf1)

      expect(refresh1.status).toBe(200)
      expect(refresh1.body.token).toBeDefined()
      const cookies2 = refresh1.headers['set-cookie'] || []
      const rt2 = extractCookie(cookies2, 'refreshToken')
      const csrf2 = extractCookie(cookies2, 'skillbridge_csrf')
      expect(rt2).toBeTruthy()
      expect(rt2).not.toBe(rt1)

      // Replay already-rotated rt1 -> MUST trigger reuse detection & revoke ENTIRE family (including rt2)
      const reuseRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`refreshToken=${rt1}`, `skillbridge_csrf=${csrf1}`])
        .set('X-CSRF-Token', csrf1)

      expect(reuseRes.status).toBe(401)
      expect(reuseRes.body.code).toBe('REFRESH_TOKEN_REUSE_DETECTED')

      // Now rt2 (same family) MUST ALSO be rejected
      const rt2AfterReuse = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`refreshToken=${rt2}`, `skillbridge_csrf=${csrf2}`])
        .set('X-CSRF-Token', csrf2)

      expect(rt2AfterReuse.status).toBe(401)
    })

    it('rejects expired refresh tokens cleanly with 401 REFRESH_TOKEN_EXPIRED', async () => {
      const loginRes = await request(app).post('/api/auth/login').send({
        email: userAEmail,
        password: 'StrongPassword@123',
      })
      const cookies = loginRes.headers['set-cookie'] || []
      const rt = extractCookie(cookies, 'refreshToken')
      const csrf = extractCookie(cookies, 'skillbridge_csrf')

      await sessionService._forceExpireTokenForTest(rt)

      const res = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`refreshToken=${rt}`, `skillbridge_csrf=${csrf}`])
        .set('X-CSRF-Token', csrf)

      expect(res.status).toBe(401)
      expect(res.body.code).toBe('REFRESH_TOKEN_EXPIRED')
    })

    it('revokes access token & all sessions on logout-all', async () => {
      const loginRes = await request(app).post('/api/auth/login').send({
        email: userAEmail,
        password: 'StrongPassword@123',
      })
      const token = loginRes.body.token
      const cookies = loginRes.headers['set-cookie'] || []
      const rt = extractCookie(cookies, 'refreshToken')
      const csrf = extractCookie(cookies, 'skillbridge_csrf')

      const logoutAllRes = await request(app)
        .post('/api/auth/logout-all')
        .set('Authorization', `Bearer ${token}`)
      expect(logoutAllRes.status).toBe(200)

      // Access token revoked
      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
      expect(meRes.status).toBe(401)
      expect(meRes.body.code).toBe('TOKEN_REVOKED')

      // Refresh token revoked
      const refRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`refreshToken=${rt}`, `skillbridge_csrf=${csrf}`])
        .set('X-CSRF-Token', csrf)
      expect(refRes.status).toBe(401)
    })
  })

  // --------------------------------------------------------------------------
  // 3. PASSWORD RESET WORKFLOW
  // --------------------------------------------------------------------------
  describe('Password Reset Workflow', () => {
    it('returns identical generic response for existing and unknown emails (no enumeration)', async () => {
      const existingRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: userAEmail })
      const unknownRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'nonexistent.account.999@skillbridge.io' })

      expect(existingRes.status).toBe(200)
      expect(unknownRes.status).toBe(200)
      expect(existingRes.body.message).toBe(unknownRes.body.message)
    })

    it('validates single-use reset token, updates password, revokes prior sessions, and blocks reuse/expiry', async () => {
      // Login before reset to get an active refresh session
      const preLogin = await request(app).post('/api/auth/login').send({
        email: userAEmail,
        password: 'StrongPassword@123',
      })
      const preCookies = preLogin.headers['set-cookie'] || []
      const oldRt = extractCookie(preCookies, 'refreshToken')
      const oldCsrf = extractCookie(preCookies, 'skillbridge_csrf')

      // Seed a known reset token hash (simulating the link emailed to user)
      const rawResetToken = generateOpaqueToken(32)
      await userStore.updateUser(userAId, {
        passwordResetTokenHash: hashToken(rawResetToken),
        passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      })

      // Invalid token rejected
      const invalidRes = await request(app).post('/api/auth/reset-password').send({
        token: generateOpaqueToken(32),
        password: 'NewStrongPassword@789',
        confirmPassword: 'NewStrongPassword@789',
      })
      expect(invalidRes.status).toBe(400)

      // Valid reset succeeds
      const validRes = await request(app).post('/api/auth/reset-password').send({
        token: rawResetToken,
        password: 'NewStrongPassword@789',
        confirmPassword: 'NewStrongPassword@789',
      })
      expect(validRes.status).toBe(200)

      // Reusing same token fails
      const reuseRes = await request(app).post('/api/auth/reset-password').send({
        token: rawResetToken,
        password: 'AnotherPassword@999',
        confirmPassword: 'AnotherPassword@999',
      })
      expect(reuseRes.status).toBe(400)

      // Expired token fails
      const expiredRaw = generateOpaqueToken(32)
      await userStore.updateUser(userAId, {
        passwordResetTokenHash: hashToken(expiredRaw),
        passwordResetExpiresAt: new Date(Date.now() - 1000),
      })
      const expiredRes = await request(app).post('/api/auth/reset-password').send({
        token: expiredRaw,
        password: 'AnotherPassword@999',
        confirmPassword: 'AnotherPassword@999',
      })
      expect(expiredRes.status).toBe(400)
      expect(expiredRes.body.code).toBe('RESET_TOKEN_EXPIRED')

      // Prior refresh session was revoked by password reset
      const oldRefreshCheck = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', [`refreshToken=${oldRt}`, `skillbridge_csrf=${oldCsrf}`])
        .set('X-CSRF-Token', oldCsrf)
      expect(oldRefreshCheck.status).toBe(401)

      // Login works with new password
      const newLogin = await request(app).post('/api/auth/login').send({
        email: userAEmail,
        password: 'NewStrongPassword@789',
      })
      expect(newLogin.status).toBe(200)
      userAToken = newLogin.body.token
    })
  })

  // --------------------------------------------------------------------------
  // 4. EMAIL VERIFICATION WORKFLOW
  // --------------------------------------------------------------------------
  describe('Email Verification Workflow', () => {
    it('verifies email with valid single-use token, blocks reuse/expiry, and handles resend', async () => {
      const rawVerifyToken = generateOpaqueToken(32)
      await userStore.updateUser(userAId, {
        isVerified: false,
        emailVerifiedAt: null,
        emailVerificationTokenHash: hashToken(rawVerifyToken),
        emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })

      // Resend verification works while unverified
      const resendRes = await request(app)
        .post('/api/auth/resend-verification')
        .set('Authorization', `Bearer ${userAToken}`)
      expect(resendRes.status).toBe(200)

      // Re-attach known token for verification assertion
      await userStore.updateUser(userAId, {
        emailVerificationTokenHash: hashToken(rawVerifyToken),
        emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })

      // Invalid token rejected
      const badRes = await request(app)
        .post('/api/auth/verify-email')
        .send({ token: generateOpaqueToken(32) })
      expect(badRes.status).toBe(400)

      // Valid verification succeeds
      const okRes = await request(app)
        .post('/api/auth/verify-email')
        .send({ token: rawVerifyToken })
      expect(okRes.status).toBe(200)

      // Reusing same token fails
      const reuseRes = await request(app)
        .post('/api/auth/verify-email')
        .send({ token: rawVerifyToken })
      expect(reuseRes.status).toBe(400)

      // Already-verified resend returns alreadyVerified: true
      const alreadyRes = await request(app)
        .post('/api/auth/resend-verification')
        .set('Authorization', `Bearer ${userAToken}`)
      expect(alreadyRes.status).toBe(200)
      expect(alreadyRes.body.alreadyVerified).toBe(true)

      // Expired verification token rejected
      const expVerify = generateOpaqueToken(32)
      await userStore.updateUser(userBId, {
        emailVerificationTokenHash: hashToken(expVerify),
        emailVerificationExpiresAt: new Date(Date.now() - 1000),
      })
      const expRes = await request(app)
        .post('/api/auth/verify-email')
        .send({ token: expVerify })
      expect(expRes.status).toBe(400)
      expect(expRes.body.code).toBe('VERIFICATION_TOKEN_EXPIRED')
    })
  })

  // --------------------------------------------------------------------------
  // 5. BINARY RESUME UPLOAD SECURITY & SIGNED URL ACCESS
  // --------------------------------------------------------------------------
  describe('Resume Upload Binary Validation & Signed URL Access', () => {
    let uploadedResumeId

    it('accepts valid PDF and DOCX binary files and stores private publicId', async () => {
      const pdfRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${userAToken}`)
        .attach('resume', buildMinimalValidPdf(), {
          filename: 'valid_resume.pdf',
          contentType: 'application/pdf',
        })
      expect(pdfRes.status).toBe(201)
      expect(pdfRes.body.data.publicId).toBeDefined()
      expect(pdfRes.body.data.url).toBe('') // Private asset: no public URL stored
      uploadedResumeId = pdfRes.body.data.id

      const docxRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${userAToken}`)
        .attach('resume', buildMinimalValidDocx(), {
          filename: 'valid_resume.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      expect(docxRes.status).toBe(201)
      expect(docxRes.body.data.publicId).toBeDefined()
    })

    it('rejects disguised executable (.exe renamed to .pdf), arbitrary ZIP, corrupted PDF, oversized, and missing file', async () => {
      const exeRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${userAToken}`)
        .attach('resume', buildFakeExeDisguisedAsPdf(), {
          filename: 'disguised_malware.pdf',
          contentType: 'application/pdf',
        })
      expect(exeRes.status).toBe(400)

      const zipRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${userAToken}`)
        .attach('resume', buildArbitraryZip(), {
          filename: 'arbitrary_archive.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      expect(zipRes.status).toBe(400)

      const corruptRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${userAToken}`)
        .attach('resume', Buffer.from('%PDF-1.4 truncated'), {
          filename: 'corrupt.pdf',
          contentType: 'application/pdf',
        })
      expect(corruptRes.status).toBe(400)

      const hugeBuffer = Buffer.concat([buildMinimalValidPdf(), Buffer.alloc(5 * 1024 * 1024 + 1024, 0x20)])
      const hugeRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${userAToken}`)
        .attach('resume', hugeBuffer, {
          filename: 'oversized.pdf',
          contentType: 'application/pdf',
        })
      expect(hugeRes.status).toBe(400)

      const missingRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({})
      expect(missingRes.status).toBe(400)
    })

    it('generates signed URL for resume owner and blocks other students (IDOR)', async () => {
      const ownerRes = await request(app)
        .get(`/api/student/resumes/${uploadedResumeId}/access`)
        .set('Authorization', `Bearer ${userAToken}`)
      expect(ownerRes.status).toBe(200)
      expect(ownerRes.body.data.url).toContain('authenticated')
      expect(ownerRes.body.data.expiresAt).toBeDefined()

      const otherUserRes = await request(app)
        .get(`/api/student/resumes/${uploadedResumeId}/access`)
        .set('Authorization', `Bearer ${userBToken}`)
      expect(otherUserRes.status).toBe(403)

      const otherDeleteRes = await request(app)
        .delete(`/api/student/resumes/${uploadedResumeId}`)
        .set('Authorization', `Bearer ${userBToken}`)
      expect(otherDeleteRes.status).toBe(404)
    })
  })

  // --------------------------------------------------------------------------
  // 6. CSRF PROTECTION
  // --------------------------------------------------------------------------
  describe('Double-Submit CSRF Protection', () => {
    it('rejects cookie-authenticated mutations without or with mismatched X-CSRF-Token, allows valid token, GET, and Bearer-only', async () => {
      const loginRes = await request(app).post('/api/auth/login').send({
        email: userAEmail,
        password: 'NewStrongPassword@789',
      })
      const cookies = loginRes.headers['set-cookie'] || []
      const accessCookie = extractCookie(cookies, 'token')
      const csrfCookie = extractCookie(cookies, 'skillbridge_csrf')

      // Cookie-auth mutation WITHOUT CSRF header -> 403
      const missingCsrf = await request(app)
        .put('/api/student/profile')
        .set('Cookie', [`token=${accessCookie}`, `skillbridge_csrf=${csrfCookie}`])
        .send({ headline: 'Should fail without CSRF' })
      expect(missingCsrf.status).toBe(403)
      expect(missingCsrf.body.code).toBe('CSRF_TOKEN_MISSING')

      // Cookie-auth mutation WITH MISMATCHED CSRF header -> 403
      const mismatchedCsrf = await request(app)
        .put('/api/student/profile')
        .set('Cookie', [`token=${accessCookie}`, `skillbridge_csrf=${csrfCookie}`])
        .set('X-CSRF-Token', 'wrong_csrf_token_value')
        .send({ headline: 'Should fail with wrong CSRF' })
      expect(mismatchedCsrf.status).toBe(403)
      expect(mismatchedCsrf.body.code).toBe('CSRF_TOKEN_MISMATCH')

      // Cookie-auth mutation WITH VALID CSRF header -> 200
      const validCsrf = await request(app)
        .put('/api/student/profile')
        .set('Cookie', [`token=${accessCookie}`, `skillbridge_csrf=${csrfCookie}`])
        .set('X-CSRF-Token', csrfCookie)
        .send({ headline: 'Valid CSRF update' })
      expect(validCsrf.status).toBe(200)

      // Safe GET request unaffected by CSRF
      const safeGet = await request(app)
        .get('/api/student/profile')
        .set('Cookie', [`token=${accessCookie}`])
      expect(safeGet.status).toBe(200)

      // Bearer-only mutation unaffected by CSRF
      const bearerOnly = await request(app)
        .put('/api/student/profile')
        .set('Authorization', `Bearer ${loginRes.body.token}`)
        .send({ headline: 'Bearer only update' })
      expect(bearerOnly.status).toBe(200)
    })
  })

  // --------------------------------------------------------------------------
  // 7. ACTIVE SESSION MANAGEMENT & SESSION IDOR PROTECTION
  // --------------------------------------------------------------------------
  describe('Active Session Management & IDOR Protection', () => {
    it('lists own sessions without exposing tokenHash and prevents cross-user revocation', async () => {
      const loginA = await request(app)
        .post('/api/auth/login')
        .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/125.0')
        .send({ email: userAEmail, password: 'NewStrongPassword@789' })
      expect(loginA.status).toBe(200)

      const sessionsRes = await request(app)
        .get('/api/auth/sessions')
        .set('Authorization', `Bearer ${loginA.body.token}`)
      expect(sessionsRes.status).toBe(200)
      expect(Array.isArray(sessionsRes.body.data)).toBe(true)
      expect(sessionsRes.body.data.length).toBeGreaterThanOrEqual(1)

      const firstSession = sessionsRes.body.data[0]
      expect(firstSession.id).toBeDefined()
      expect(firstSession.deviceSummary).toContain('Chrome')
      expect(firstSession.tokenHash).toBeUndefined()
      expect(firstSession.replacedByHash).toBeUndefined()

      // User B tries to revoke User A's session -> 403 Forbidden
      const crossRevoke = await request(app)
        .delete(`/api/auth/sessions/${firstSession.id}`)
        .set('Authorization', `Bearer ${userBToken}`)
      expect(crossRevoke.status).toBe(403)

      // User A revokes own session -> 200
      const ownRevoke = await request(app)
        .delete(`/api/auth/sessions/${firstSession.id}`)
        .set('Authorization', `Bearer ${loginA.body.token}`)
      expect(ownRevoke.status).toBe(200)
    })
  })
})
