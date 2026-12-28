import { describe, it, expect } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { AppError } from '../src/utils/AppError.js'
import { asyncHandler } from '../src/middleware/asyncHandler.js'
import { EmailLog } from '../src/models/EmailLog.js'
import { emailService } from '../src/services/emailService.js'
import {
  APPLICATION_STATUS,
  normalizeApplicationStatus,
  isValidApplicationStatus,
} from '../src/constants/applicationStatus.js'

describe('Phase 1.1 — Technical Debt Resolution Verification', () => {
  it('AppError constructs operational error with statusCode and machine-readable code', () => {
    const err = new AppError('Resource missing', 404, 'CUSTOM_NOT_FOUND')
    expect(err).toBeInstanceOf(Error)
    expect(err.statusCode).toBe(404)
    expect(err.status).toBe(404)
    expect(err.code).toBe('CUSTOM_NOT_FOUND')
    expect(err.isOperational).toBe(true)
  })

  it('asyncHandler forwards rejected promises to Express next()', async () => {
    const boom = new AppError('Async failure', 400, 'ASYNC_TEST_ERROR')
    const handler = asyncHandler(async () => {
      throw boom
    })

    let forwarded = null
    await new Promise((resolve) => {
      handler({}, {}, (err) => {
        forwarded = err
        resolve()
      })
    })

    expect(forwarded).toBe(boom)
  })

  it('EmailLog schema defines idempotencyKey index and 90-day TTL index on createdAt', () => {
    const indexes = EmailLog.schema.indexes()
    const hasTtlIndex = indexes.some(
      ([fields, options]) =>
        fields.createdAt === 1 && options?.expireAfterSeconds === 90 * 24 * 60 * 60
    )
    const hasIdempotencyIndex = indexes.some(([fields]) => fields.idempotencyKey === 1)
    expect(hasTtlIndex).toBe(true)
    expect(hasIdempotencyIndex).toBe(true)
  })

  it('canonical application statuses normalize legacy labels and reject invalid statuses', () => {
    expect(normalizeApplicationStatus('Applied')).toBe(APPLICATION_STATUS.APPLIED)
    expect(normalizeApplicationStatus('Under Review')).toBe(APPLICATION_STATUS.IN_REVIEW)
    expect(normalizeApplicationStatus('Shortlisted')).toBe(APPLICATION_STATUS.SHORTLISTED)
    expect(normalizeApplicationStatus('Interview Scheduled')).toBe(APPLICATION_STATUS.INTERVIEW)
    expect(normalizeApplicationStatus('Selected')).toBe(APPLICATION_STATUS.OFFER)
    expect(normalizeApplicationStatus('Hired')).toBe(APPLICATION_STATUS.HIRED)
    expect(normalizeApplicationStatus('Rejected')).toBe(APPLICATION_STATUS.REJECTED)
    expect(normalizeApplicationStatus('Withdrawn')).toBe(APPLICATION_STATUS.WITHDRAWN)
    expect(isValidApplicationStatus('totally-invalid-stage')).toBe(false)
  })

  it('login does NOT dispatch registration confirmation emails while registration does', async () => {
    emailService.clearCache()
    const uniqueEmail = `phase11.auth.${Date.now()}@skillbridge.io`

    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Phase One Tester',
      email: uniqueEmail,
      password: 'Password@123',
      confirmPassword: 'Password@123',
      role: 'student',
      terms: true,
    })
    expect(regRes.status).toBe(201)

    // Allow microtask queue to flush simulated registration email
    await new Promise((r) => setTimeout(r, 50))
    const logsAfterRegister = emailService
      .getDeliveryLogs()
      .filter((l) => l.to.includes(uniqueEmail) && l.metadata?.type === 'registration')
    expect(logsAfterRegister.length).toBe(1)

    // Clear cache so if login erroneously sent an email, it would NOT be deduplicated
    emailService.clearCache()

    const loginRes = await request(app).post('/api/auth/login').send({
      email: uniqueEmail,
      password: 'Password@123',
      role: 'student',
    })
    expect(loginRes.status).toBe(200)

    await new Promise((r) => setTimeout(r, 50))
    const logsAfterLogin = emailService
      .getDeliveryLogs()
      .filter((l) => l.to.includes(uniqueEmail) && l.metadata?.type === 'registration')
    expect(logsAfterLogin.length).toBe(0)
  })
})
