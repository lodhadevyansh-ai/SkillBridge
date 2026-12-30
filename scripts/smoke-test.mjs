#!/usr/bin/env node
import { pathToFileURL } from 'url'

const DEFAULT_TIMEOUT_MS = 10000

export function validateBaseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('A target base URL is required (e.g., node scripts/smoke-test.mjs http://localhost:5000).')
  }
  let parsed
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error(`Invalid target URL: "${rawUrl}". Must be a valid http:// or https:// URL.`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol "${parsed.protocol}". Only http:// and https:// URLs are supported.`)
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '')
}

async function fetchWithTimeout(url, { timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`Request timed out after ${timeoutMs}ms`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Execute all SkillBridge post-deployment smoke tests against a live single-service URL.
 */
export async function runSmokeTests(
  rawBaseUrl,
  { timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch, silent = false } = {}
) {
  const baseUrl = validateBaseUrl(rawBaseUrl)
  const results = []

  const record = (name, passed, detail) => {
    results.push({ name, passed, detail })
    if (!silent) {
      console.log(`${passed ? 'PASS' : 'FAIL'} | ${name} — ${detail}`)
    }
  }

  if (!silent) {
    console.log(`\nRunning SkillBridge deployment smoke tests against: ${baseUrl}\n`)
  }

  let homepageHeaders = null

  // 1. Homepage (GET /)
  try {
    const res = await fetchWithTimeout(`${baseUrl}/`, { timeoutMs, fetchImpl })
    homepageHeaders = res.headers
    const ct = res.headers.get('content-type') || ''
    const html = await res.text()
    const isHtml = /text\/html/i.test(ct)
    const hasEntry = html.includes('id="root"') || /<html/i.test(html)
    const ok = res.status === 200 && isHtml && hasEntry
    record(
      'Homepage (GET /)',
      ok,
      ok ? `HTTP ${res.status}, valid HTML entry point` : `HTTP ${res.status}, content-type="${ct}"`
    )
  } catch (err) {
    record('Homepage (GET /)', false, err.message)
  }

  // 2. SPA Routing (GET /login)
  try {
    const res = await fetchWithTimeout(`${baseUrl}/login`, { timeoutMs, fetchImpl })
    const ct = res.headers.get('content-type') || ''
    const html = await res.text()
    const ok = res.status === 200 && /text\/html/i.test(ct) && (html.includes('id="root"') || /<html/i.test(html))
    record(
      'SPA Routing (GET /login)',
      ok,
      ok ? `HTTP ${res.status}, SPA fallback HTML served` : `HTTP ${res.status}, content-type="${ct}"`
    )
  } catch (err) {
    record('SPA Routing (GET /login)', false, err.message)
  }

  // 3. API Health / Liveness (GET /api/health)
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/health`, { timeoutMs, fetchImpl })
    const ct = res.headers.get('content-type') || ''
    const body = /application\/json/i.test(ct) ? await res.json() : null
    const ok = res.status === 200 && body?.status === 'healthy'
    record(
      'API Liveness (GET /api/health)',
      ok,
      ok
        ? `HTTP ${res.status}, status="${body.status}", database="${body.database}"`
        : `HTTP ${res.status}, status="${body?.status || 'invalid'}"`
    )
  } catch (err) {
    record('API Liveness (GET /api/health)', false, err.message)
  }

  // 4. API Readiness (GET /api/health/ready)
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/health/ready`, { timeoutMs, fetchImpl })
    const ct = res.headers.get('content-type') || ''
    const body = /application\/json/i.test(ct) ? await res.json() : null
    const checks = body?.checks || {}
    const ok =
      res.status === 200 &&
      body?.status === 'ready' &&
      checks.database?.status === 'ok' &&
      checks.memory?.status === 'ok' &&
      checks.frontendBundle?.status === 'ok'
    record(
      'API Readiness (GET /api/health/ready)',
      ok,
      ok
        ? `HTTP ${res.status}, status="ready" (db=${checks.database.status}, mem=${checks.memory.status}, bundle=${checks.frontendBundle.status})`
        : `HTTP ${res.status}, status="${body?.status || 'invalid'}"`
    )
  } catch (err) {
    record('API Readiness (GET /api/health/ready)', false, err.message)
  }

  // 5. Unknown API Route (GET /api/unknown)
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/unknown`, { timeoutMs, fetchImpl })
    const ct = res.headers.get('content-type') || ''
    const isJson = /application\/json/i.test(ct)
    const body = isJson ? await res.json() : null
    const ok = res.status === 404 && isJson && body?.success === false
    record(
      'Unknown API 404 (GET /api/unknown)',
      ok,
      ok
        ? `HTTP 404 JSON returned (no SPA fallback)`
        : `HTTP ${res.status}, content-type="${ct}"`
    )
  } catch (err) {
    record('Unknown API 404 (GET /api/unknown)', false, err.message)
  }

  // 6. Security Headers (Helmet)
  try {
    const headers = homepageHeaders || (await fetchWithTimeout(`${baseUrl}/api/health`, { timeoutMs, fetchImpl })).headers
    const xcto = headers.get('x-content-type-options') || ''
    const xfo = headers.get('x-frame-options') || ''
    const csp = headers.get('content-security-policy') || ''
    const referrer = headers.get('referrer-policy') || ''

    const missing = []
    if (xcto.toLowerCase() !== 'nosniff') missing.push('x-content-type-options')
    if (!xfo && !/frame-ancestors/i.test(csp)) missing.push('x-frame-options/frame-ancestors')
    if (!referrer) missing.push('referrer-policy')
    if (!csp) missing.push('content-security-policy')

    const ok = missing.length === 0
    record(
      'Security Headers (Helmet)',
      ok,
      ok ? 'All required Helmet headers present' : `Missing headers: ${missing.join(', ')}`
    )
  } catch (err) {
    record('Security Headers (Helmet)', false, err.message)
  }

  const passedCount = results.filter((r) => r.passed).length
  const failedCount = results.length - passedCount
  const allPassed = failedCount === 0

  if (!silent) {
    console.log(`\nSmoke Test Summary: ${passedCount}/${results.length} passed, ${failedCount} failed.\n`)
  }

  return { allPassed, passedCount, failedCount, baseUrl, results }
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href

if (isDirectExecution) {
  const targetUrl = process.argv[2] || process.env.SMOKE_TEST_URL
  runSmokeTests(targetUrl)
    .then((summary) => {
      process.exit(summary.allPassed ? 0 : 1)
    })
    .catch((err) => {
      console.error(`FAIL | Smoke test initialization — ${err.message}`)
      process.exit(1)
    })
}
