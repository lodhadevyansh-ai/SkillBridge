import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import mongoose from 'mongoose'
import request from 'supertest'
import app from '../src/app.js'
import { validateEnv } from '../src/config/env.js'
import { sanitizeLogMeta } from '../src/utils/logger.js'
import { connectTestDatabase, disconnectTestDatabase } from './setup.js'
import { runSmokeTests, validateBaseUrl } from '../../scripts/smoke-test.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const REPO_ROOT = path.resolve(__dirname, '..', '..')

describe('Phase 1.6 — Production Deployment Hardening, Health/Readiness & Smoke Test Suite', () => {
  const originalEnv = { ...process.env }

  beforeAll(async () => {
    await connectTestDatabase('phase16_suite')
  })

  afterEach(() => {
    process.env.NODE_ENV = originalEnv.NODE_ENV
    if (originalEnv.HEALTH_MAX_HEAP_MB === undefined) {
      delete process.env.HEALTH_MAX_HEAP_MB
    } else {
      process.env.HEALTH_MAX_HEAP_MB = originalEnv.HEALTH_MAX_HEAP_MB
    }
    if (originalEnv.CLIENT_DIST_PATH === undefined) {
      delete process.env.CLIENT_DIST_PATH
    } else {
      process.env.CLIENT_DIST_PATH = originalEnv.CLIENT_DIST_PATH
    }
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. Strict Zod Environment Validation
  // --------------------------------------------------------------------------
  describe('Zod Environment Validation (server/src/config/env.js)', () => {
    it('fails fast in production when MONGODB_URI or JWT_SECRET is missing or weak without leaking secret values', () => {
      const weakSecret = 'super_secret_too_short_123'
      expect(() =>
        validateEnv({
          NODE_ENV: 'production',
          JWT_SECRET: weakSecret,
        })
      ).toThrow(/MONGODB_URI/)

      let caughtMessage = ''
      try {
        validateEnv({
          NODE_ENV: 'production',
          MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/skillbridge',
          JWT_SECRET: weakSecret,
        })
      } catch (err) {
        caughtMessage = err.message
      }
      expect(caughtMessage).toMatch(/JWT_SECRET/)
      expect(caughtMessage).not.toContain(weakSecret)
    })

    it('rejects invalid URLs, weak JWT_REFRESH_SECRET, and incomplete Cloudinary configuration', () => {
      expect(() =>
        validateEnv({
          NODE_ENV: 'development',
          CLIENT_URL: 'not-a-valid-url',
        })
      ).toThrow(/CLIENT_URL/)

      expect(() =>
        validateEnv({
          NODE_ENV: 'production',
          MONGODB_URI: 'mongodb+srv://u:p@cluster.mongodb.net/db',
          JWT_SECRET: 'a_very_strong_production_jwt_secret_over_32_characters_long',
          JWT_REFRESH_SECRET: 'short_refresh',
        })
      ).toThrow(/JWT_REFRESH_SECRET/)

      expect(() =>
        validateEnv({
          NODE_ENV: 'development',
          CLOUDINARY_CLOUD_NAME: 'only_cloud_name_set',
        })
      ).toThrow(/Cloudinary/)
    })

    it('accepts valid production, development, and test configurations', () => {
      const prod = validateEnv({
        NODE_ENV: 'production',
        PORT: '8080',
        MONGODB_URI: 'mongodb+srv://u:p@cluster.mongodb.net/skillbridge',
        JWT_SECRET: 'a_very_strong_production_jwt_secret_over_32_characters_long',
        FRONTEND_URL: 'https://skillbridge.onrender.com',
      })
      expect(prod.NODE_ENV).toBe('production')
      expect(prod.PORT).toBe(8080)

      const dev = validateEnv({ NODE_ENV: 'development' })
      expect(dev.PORT).toBe(5000)
      expect(dev.JWT_SECRET.length).toBeGreaterThanOrEqual(32)

      const testCfg = validateEnv({ NODE_ENV: 'test' })
      expect(testCfg.NODE_ENV).toBe('test')
    })
  })

  // --------------------------------------------------------------------------
  // B & C. Deep Liveness (/api/health) & Readiness (/api/health/ready)
  // --------------------------------------------------------------------------
  describe('Deep Liveness & Readiness Probes', () => {
    it('GET /api/health returns 200 with live MongoDB ping latency and never exposes sensitive values', async () => {
      const res = await request(app).get('/api/health')

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.status).toBe('healthy')
      expect(res.body.database).toBe('connected')
      expect(typeof res.body.databaseLatencyMs).toBe('number')
      expect(res.body.timestamp).toBeTruthy()
      const serialized = JSON.stringify(res.body)
      expect(serialized).not.toContain('mongodb://')
      expect(serialized).not.toContain('mongodb+srv://')
      expect(serialized).not.toContain(process.env.JWT_SECRET || 'JWT_SECRET')
    })

    it('GET /api/health returns 200 even when MongoDB is temporarily unavailable (liveness vs readiness)', async () => {
      try {
        await disconnectTestDatabase()
        process.env.NODE_ENV = 'production'

        const healthRes = await request(app).get('/api/health')
        expect(healthRes.status).toBe(200)
        expect(healthRes.body.success).toBe(true)
        expect(healthRes.body.status).toBe('healthy')
        expect(healthRes.body.database).not.toBe('connected')

        // Readiness MUST return 503 when MongoDB is unavailable
        const readyRes = await request(app).get('/api/health/ready')
        expect(readyRes.status).toBe(503)
        expect(readyRes.body.status).toBe('not_ready')
        expect(readyRes.body.checks.database.status).toBe('error')
      } finally {
        process.env.NODE_ENV = 'test'
        await connectTestDatabase('phase16_suite')
      }
    })

    it('GET /api/health/ready returns 200 when MongoDB is connected and all readiness checks pass', async () => {
      // Non-production backend-only environment (no dist/ required)
      const devReadyRes = await request(app).get('/api/health/ready')
      expect(devReadyRes.status).toBe(200)
      expect(devReadyRes.body.status).toBe('ready')
      expect(devReadyRes.body.checks.database.status).toBe('ok')
      expect(typeof devReadyRes.body.checks.database.latencyMs).toBe('number')
      expect(devReadyRes.body.checks.memory.status).toBe('ok')
      expect(devReadyRes.body.checks.frontendBundle.status).toBe('ok')

      // Production mode with an actual compiled index.html artifact
      const tempDist = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-dist-'))
      try {
        fs.writeFileSync(path.join(tempDist, 'index.html'), '<!doctype html><div id="root"></div>')
        process.env.NODE_ENV = 'production'
        process.env.CLIENT_DIST_PATH = tempDist

        const prodReadyRes = await request(app).get('/api/health/ready')
        expect(prodReadyRes.status).toBe(200)
        expect(prodReadyRes.body.status).toBe('ready')
        expect(prodReadyRes.body.checks.frontendBundle).toEqual({ status: 'ok', present: true })
        const serialized = JSON.stringify(prodReadyRes.body)
        expect(serialized).not.toContain('mongodb://')
        expect(serialized).not.toContain(process.env.JWT_SECRET || 'JWT_SECRET')
      } finally {
        fs.rmSync(tempDist, { recursive: true, force: true })
      }
    })

    it('GET /api/health/ready handles database ping errors gracefully without crashing and returns 503', async () => {
      const adminMock = {
        ping: vi.fn().mockRejectedValue(new Error('Simulated MongoDB network timeout')),
      }
      const adminSpy = vi.spyOn(mongoose.connection.db, 'admin').mockReturnValue(adminMock)
      try {
        const res = await request(app).get('/api/health/ready')
        expect(res.status).toBe(503)
        expect(res.body.status).toBe('not_ready')
        expect(res.body.checks.database.status).toBe('error')
        expect(res.body.checks.database.reason).toBe('ping_failed')
      } finally {
        adminSpy.mockRestore()
      }
    })

    it('GET /api/health/ready returns 503 when production frontend bundle is missing or memory exceeds threshold', async () => {
      process.env.NODE_ENV = 'production'
      process.env.CLIENT_DIST_PATH = path.join(REPO_ROOT, 'non_existent_dist_dir_for_test')
      const missingBundle = await request(app).get('/api/health/ready')
      expect(missingBundle.status).toBe(503)
      expect(missingBundle.body.status).toBe('not_ready')
      expect(missingBundle.body.checks.frontendBundle.status).toBe('error')

      process.env.NODE_ENV = 'test'
      delete process.env.CLIENT_DIST_PATH
      process.env.HEALTH_MAX_HEAP_MB = '1'
      const lowMem = await request(app).get('/api/health/ready')
      expect(lowMem.status).toBe(503)
      expect(lowMem.body.checks.memory.status).toBe('error')
    })
  })

  // --------------------------------------------------------------------------
  // D. Automated Smoke-Test Script Verification
  // --------------------------------------------------------------------------
  describe('Smoke-Test Script (scripts/smoke-test.mjs)', () => {
    const secureHeaders = new Headers({
      'content-type': 'text/html; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'",
    })

    function createMockFetch(overrides = {}) {
      return async (url) => {
        const pathname = new URL(url).pathname
        if (overrides[pathname]) return overrides[pathname](url)

        if (pathname === '/' || pathname === '/login') {
          return new Response('<!doctype html><html><body><div id="root"></div></body></html>', {
            status: 200,
            headers: secureHeaders,
          })
        }
        if (pathname === '/api/health') {
          return new Response(
            JSON.stringify({ success: true, status: 'healthy', database: 'connected' }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        if (pathname === '/api/health/ready') {
          return new Response(
            JSON.stringify({
              success: true,
              status: 'ready',
              checks: {
                database: { status: 'ok', latencyMs: 5 },
                memory: { status: 'ok' },
                frontendBundle: { status: 'ok' },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        if (pathname === '/api/unknown') {
          return new Response(JSON.stringify({ success: false, code: 'NOT_FOUND' }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          })
        }
        return new Response('Not found', { status: 404 })
      }
    }

    it('passes all 6 checks on a healthy single-service deployment', async () => {
      const summary = await runSmokeTests('http://localhost:5000', {
        fetchImpl: createMockFetch(),
        silent: true,
      })
      expect(summary.allPassed).toBe(true)
      expect(summary.passedCount).toBe(6)
      expect(summary.failedCount).toBe(0)
    })

    it('detects homepage, SPA, health, readiness, API 404 HTML fallback, missing headers, timeout, and invalid URLs', async () => {
      expect(() => validateBaseUrl('')).toThrow()
      expect(() => validateBaseUrl('ftp://invalid.example.com')).toThrow()

      // API 404 returning HTML instead of JSON must fail
      const bad404 = await runSmokeTests('http://localhost:5000', {
        fetchImpl: createMockFetch({
          '/api/unknown': () =>
            new Response('<html>index</html>', {
              status: 200,
              headers: { 'content-type': 'text/html' },
            }),
        }),
        silent: true,
      })
      expect(bad404.allPassed).toBe(false)

      // Missing security headers must fail
      const noSecHeaders = await runSmokeTests('http://localhost:5000', {
        fetchImpl: createMockFetch({
          '/': () =>
            new Response('<div id="root"></div>', {
              status: 200,
              headers: { 'content-type': 'text/html' },
            }),
        }),
        silent: true,
      })
      expect(noSecHeaders.allPassed).toBe(false)

      // Readiness 503 must fail
      const badReady = await runSmokeTests('http://localhost:5000', {
        fetchImpl: createMockFetch({
          '/api/health/ready': () =>
            new Response(JSON.stringify({ success: false, status: 'not_ready', checks: {} }), {
              status: 503,
              headers: { 'content-type': 'application/json' },
            }),
        }),
        silent: true,
      })
      expect(badReady.allPassed).toBe(false)

      // Request timeout must fail cleanly
      const timedOut = await runSmokeTests('http://localhost:5000', {
        timeoutMs: 25,
        fetchImpl: (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              const err = new Error('aborted')
              err.name = 'AbortError'
              reject(err)
            })
          }),
        silent: true,
      })
      expect(timedOut.allPassed).toBe(false)
    })
  })

  // --------------------------------------------------------------------------
  // E. Logger Secret Redaction & CI/Render Config Verification
  // --------------------------------------------------------------------------
  describe('Production Logger Safety & CI/Render Configuration', () => {
    it('redacts passwords, tokens, API keys, and MongoDB credentials from structured logs', () => {
      const sanitized = sanitizeLogMeta({
        password: 'MySecretPassword',
        jwtToken: 'eyJhbGciOiJIUzI1NiJ9',
        msg: 'Failed connecting to mongodb+srv://admin:SuperSecretPass@cluster0.mongodb.net/db',
        authHeader: 'Bearer super_secret_token_value',
      })

      expect(sanitized.password).toBe('[REDACTED]')
      expect(sanitized.jwtToken).toBe('[REDACTED]')
      expect(sanitized.msg).not.toContain('SuperSecretPass')
      expect(sanitized.authHeader).toBe('Bearer [REDACTED]')
      expect(sanitized.authHeader).not.toContain('super_secret_token_value')
    })

    it('verifies CI workflow and render.yaml include all Phase 1.6 quality gates', () => {
      const ciYaml = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf-8')
      expect(ciYaml).toContain('npm run test:coverage')
      expect(ciYaml).toContain('npm --prefix server run test:coverage')
      expect(ciYaml).toContain('npm --prefix server run docs:validate')
      expect(ciYaml).toContain('npm audit --audit-level=high')
      expect(ciYaml).toContain('npm run db:indexes:dry-run')
      expect(ciYaml).toContain('node scripts/smoke-test.mjs http://localhost:5000')

      const renderYaml = fs.readFileSync(path.join(REPO_ROOT, 'render.yaml'), 'utf-8')
      expect(renderYaml).toContain('healthCheckPath: /api/health')
      expect(renderYaml).toContain('startCommand: cd server && npm start')
    })
  })
})
