import { describe, it, expect, afterEach } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { buildOpenApiSpec } from '../src/config/swagger.js'
import {
  extractExpressApiRoutes,
  validateOpenApiSpecification,
} from '../src/scripts/validateOpenApi.js'

describe('Phase 1.4 — OpenAPI 3.1 & Swagger UI Documentation Suite', () => {
  const originalNodeEnv = process.env.NODE_ENV
  const originalEnableDocs = process.env.ENABLE_API_DOCS

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv
    if (originalEnableDocs === undefined) {
      delete process.env.ENABLE_API_DOCS
    } else {
      process.env.ENABLE_API_DOCS = originalEnableDocs
    }
  })

  // --------------------------------------------------------------------------
  // A. OpenAPI JSON Endpoint
  // --------------------------------------------------------------------------
  describe('GET /api/docs.json', () => {
    it('returns HTTP 200 with valid OpenAPI 3.1.0 JSON specification', async () => {
      const res = await request(app).get('/api/docs.json')

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toMatch(/application\/json/i)
      expect(res.body.openapi).toBe('3.1.0')
      expect(res.body.info?.title).toBe('SkillBridge API')
      expect(res.body.info?.version).toBe('1.0.0')
      expect(res.body.paths).toBeDefined()
      expect(Object.keys(res.body.paths).length).toBeGreaterThan(20)
      expect(res.body.components?.schemas).toBeDefined()
      expect(res.body.components?.responses).toBeDefined()
      expect(res.body.components?.securitySchemes).toBeDefined()
    })
  })

  // --------------------------------------------------------------------------
  // B. Swagger UI & Route-Scoped CSP
  // --------------------------------------------------------------------------
  describe('GET /api/docs (Swagger UI)', () => {
    it('renders Swagger UI HTML with required assets and Swagger-compatible CSP', async () => {
      const res = await request(app).get('/api/docs/').redirects(1)

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toMatch(/text\/html/i)
      expect(res.text).toContain('swagger-ui')
      expect(res.text).toContain('swagger-ui-bundle.js')
      expect(res.text).toContain('swagger-ui.css')

      const csp = res.headers['content-security-policy'] || ''
      expect(csp).toContain("script-src 'self' 'unsafe-inline'")
      expect(csp).toContain("style-src 'self' 'unsafe-inline'")
      expect(csp).toContain('data:')
    })
  })

  // --------------------------------------------------------------------------
  // C. 100% Endpoint Coverage & Route Inventory Validation
  // --------------------------------------------------------------------------
  describe('100% Express Route Coverage & OpenAPI Validation', () => {
    it('covers 100% of active Express /api/* routes with zero undocumented or stale operations', () => {
      const spec = buildOpenApiSpec()
      const activeRoutes = extractExpressApiRoutes(app)
      const validation = validateOpenApiSpecification(spec, app)

      expect(activeRoutes.length).toBeGreaterThanOrEqual(70)
      expect(validation.errors).toEqual([])
      expect(validation.valid).toBe(true)
      expect(validation.stats.coveragePercent).toBe(100)
      expect(validation.stats.undocumentedRoutes).toEqual([])
      expect(validation.stats.staleDocumentedRoutes).toEqual([])
      expect(validation.stats.documentedOperationsCount).toBe(validation.stats.activeRoutesCount)
      expect(validation.stats.uniqueOperationIdsCount).toBe(validation.stats.activeRoutesCount)
    })
  })

  // --------------------------------------------------------------------------
  // D. Reusable Schemas & Security Hygiene
  // --------------------------------------------------------------------------
  describe('Component Schemas & Error Responses', () => {
    it('defines required schemas without exposing sensitive internal fields', () => {
      const spec = buildOpenApiSpec()
      const schemas = spec.components.schemas

      const requiredSchemas = [
        'User',
        'Job',
        'Application',
        'PaginationMeta',
        'ErrorResponse',
        'StudentProfile',
        'RecruiterProfile',
        'Notification',
        'ResumeMetadata',
        'RegisterRequest',
        'LoginRequest',
        'ForgotPasswordRequest',
        'ResetPasswordRequest',
        'VerifyEmailRequest',
      ]
      for (const name of requiredSchemas) {
        expect(schemas[name]).toBeDefined()
      }

      // Ensure sensitive fields are never exposed in public User schema
      const userProps = Object.keys(schemas.User.properties || {})
      expect(userProps).not.toContain('password')
      expect(userProps).not.toContain('passwordHash')
      expect(userProps).not.toContain('passwordResetTokenHash')
      expect(userProps).not.toContain('emailVerificationTokenHash')

      // Verify PaginationMeta matches Phase 1.3 contract
      expect(schemas.PaginationMeta.required).toEqual(
        expect.arrayContaining(['page', 'limit', 'total', 'totalPages'])
      )
      expect(schemas.PaginationMeta.properties.limit.maximum).toBe(50)

      // Verify standardized error responses exist
      for (const resp of [
        'BadRequest',
        'Unauthorized',
        'Forbidden',
        'NotFound',
        'Conflict',
        'TooManyRequests',
        'InternalServerError',
      ]) {
        expect(spec.components.responses[resp]).toBeDefined()
      }

      // Verify multipart/form-data is documented for binary resume upload
      const resumeUploadOp = spec.paths['/api/student/resumes']?.post
      expect(resumeUploadOp?.requestBody?.content?.['multipart/form-data']).toBeDefined()
    })
  })

  // --------------------------------------------------------------------------
  // E. Authentication, Cookie, CSRF & Role Documentation
  // --------------------------------------------------------------------------
  describe('Authentication & Role Documentation', () => {
    it('documents Bearer JWT, HTTP-only cookies, CSRF header, and role requirements accurately', () => {
      const spec = buildOpenApiSpec()
      const schemes = spec.components.securitySchemes

      expect(schemes.bearerAuth).toMatchObject({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      })
      expect(schemes.accessTokenCookie).toMatchObject({
        type: 'apiKey',
        in: 'cookie',
        name: 'token',
      })
      expect(schemes.refreshTokenCookie).toMatchObject({
        type: 'apiKey',
        in: 'cookie',
        name: 'refreshToken',
      })
      expect(schemes.csrfTokenHeader).toMatchObject({
        type: 'apiKey',
        in: 'header',
        name: 'X-CSRF-Token',
      })

      expect(spec.paths['/api/auth/refresh'].post.security).toEqual([
        { refreshTokenCookie: [], csrfTokenHeader: [] },
      ])
      expect(spec.paths['/api/student/profile'].get['x-required-role']).toBe('student')
      expect(spec.paths['/api/recruiter/jobs'].post['x-required-role']).toBe('recruiter')
      expect(spec.paths['/api/admin/audit-logs'].get['x-required-role']).toBe('admin')
      expect(spec.paths['/api/health'].get['x-required-role']).toBe('public')
    })
  })

  // --------------------------------------------------------------------------
  // F. Production Access Control (ENABLE_API_DOCS)
  // --------------------------------------------------------------------------
  describe('Production Access Control (ENABLE_API_DOCS)', () => {
    it('blocks /api/docs and /api/docs.json in production when ENABLE_API_DOCS is not true, while keeping API functional', async () => {
      process.env.NODE_ENV = 'production'
      delete process.env.ENABLE_API_DOCS

      const jsonRes = await request(app).get('/api/docs.json')
      expect(jsonRes.status).toBe(404)
      expect(jsonRes.body.success).toBe(false)

      const uiRes = await request(app).get('/api/docs/')
      expect(uiRes.status).toBe(404)

      // Existing API routes continue functioning normally
      const csrfRes = await request(app).get('/api/auth/csrf-token')
      expect(csrfRes.status).toBe(200)
      expect(csrfRes.body.success).toBe(true)
    })

    it('allows /api/docs.json in production when ENABLE_API_DOCS=true', async () => {
      process.env.NODE_ENV = 'production'
      process.env.ENABLE_API_DOCS = 'true'

      const res = await request(app).get('/api/docs.json')
      expect(res.status).toBe(200)
      expect(res.body.openapi).toBe('3.1.0')
    })
  })
})
