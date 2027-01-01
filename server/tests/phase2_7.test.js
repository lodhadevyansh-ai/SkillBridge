import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { RecommendationFeedback } from '../src/models/index.js'
import { computeSafeRate } from '../src/controllers/analytics.controller.js'
import {
  precisionAtK,
  recallAtK,
  dcgAtK,
  ndcgAtK,
  evaluateRanking,
  loadBenchmarkDataset,
  runOfflineEvaluation,
  formatMarkdownReport,
} from '../src/scripts/evaluateRecommendations.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createAdminUser } from './helpers.js'

describe('Phase 2.7 — Recommendation Evaluation Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase27_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. Information Retrieval Metric Unit Tests
  // --------------------------------------------------------------------------
  describe('IR Evaluation Metrics & Safe Rate Helpers', () => {
    it('computes Precision@5 and Precision@10 accurately with relevance threshold >= 2', () => {
      const relevance = {
        j1: 3,
        j2: 2,
        j3: 1,
        j4: 0,
        j5: 3,
        j6: 2,
        j7: 0,
        j8: 0,
        j9: 1,
        j10: 0,
      }
      const ranked = ['j1', 'j2', 'j3', 'j4', 'j5', 'j6', 'j7', 'j8', 'j9', 'j10']

      // Top 5: j1(3), j2(2), j5(3) -> 3/5 = 0.6
      expect(precisionAtK(ranked, relevance, 5)).toBeCloseTo(0.6, 5)
      // Top 10: j1, j2, j5, j6 -> 4/10 = 0.4
      expect(precisionAtK(ranked, relevance, 10)).toBeCloseTo(0.4, 5)
    })

    it('computes Recall@10 accurately and handles zero relevant jobs safely', () => {
      const relevance = { j1: 3, j2: 2, j3: 0, j4: 3, j5: 2 }
      expect(recallAtK(['j1', 'j3', 'j2'], relevance, 10)).toBeCloseTo(0.5, 5)

      // Zero relevant jobs -> returns 0 (never NaN or Infinity)
      const zeroRelevant = { j1: 0, j2: 1, j3: 0 }
      expect(recallAtK(['j1', 'j2', 'j3'], zeroRelevant, 10)).toBe(0)
      expect(Number.isNaN(recallAtK(['j1', 'j2'], zeroRelevant, 10))).toBe(false)
    })

    it('computes DCG@K and NDCG@10 accurately for ideal, reversed, and empty lists', () => {
      const relevance = { j1: 3, j2: 2, j3: 1, j4: 0 }

      // Ideal order -> NDCG = 1.0
      expect(ndcgAtK(['j1', 'j2', 'j3', 'j4'], relevance, 10)).toBeCloseTo(1.0, 5)

      // Suboptimal order -> strictly less than 1.0
      const reversedNdcg = ndcgAtK(['j4', 'j3', 'j2', 'j1'], relevance, 10)
      expect(reversedNdcg).toBeGreaterThan(0)
      expect(reversedNdcg).toBeLessThan(1)

      // Zero relevance everywhere -> NDCG = 0 (never NaN)
      expect(ndcgAtK(['j1', 'j2'], { j1: 0, j2: 0 }, 10)).toBe(0)

      // Empty ranked list or k <= 0
      expect(ndcgAtK([], relevance, 10)).toBe(0)
      expect(dcgAtK([3, 2], 0)).toBe(0)
      expect(precisionAtK([], relevance, 5)).toBe(0)
      expect(precisionAtK(['j1'], relevance, 0)).toBe(0)
    })

    it('deduplicates repeated job IDs so duplicate recommendations cannot inflate metrics', () => {
      const relevance = { j1: 3, j2: 0 }
      // Even if j1 is repeated 5 times, it must only count once
      expect(precisionAtK(['j1', 'j1', 'j1', 'j1', 'j1'], relevance, 5)).toBeCloseTo(0.2, 5)
      expect(recallAtK(['j1', 'j1', 'j1'], relevance, 10)).toBeCloseTo(1.0, 5)
    })

    it('evaluateRanking returns all four metrics and computeSafeRate never produces NaN/Infinity', () => {
      const result = evaluateRanking(['j1', 'j2'], { j1: 3, j2: 2, j3: 3 })
      expect(result).toHaveProperty('precisionAt5')
      expect(result).toHaveProperty('precisionAt10')
      expect(result).toHaveProperty('recallAt10')
      expect(result).toHaveProperty('ndcgAt10')

      expect(computeSafeRate(25, 100)).toBe(25)
      expect(computeSafeRate(1, 3)).toBe(33.33)
      expect(computeSafeRate(10, 0)).toBe(0)
      expect(computeSafeRate(0, 0)).toBe(0)
      expect(computeSafeRate(NaN, 10)).toBe(0)
    })
  })

  // --------------------------------------------------------------------------
  // B. Offline Benchmark Dataset & Reproducible Evaluation Engine Tests
  // --------------------------------------------------------------------------
  describe('Offline Benchmark Dataset & Evaluation Engine', () => {
    it('loads a valid synthetic benchmark dataset with >= 30 candidates and valid 0-3 relevance grades', () => {
      const dataset = loadBenchmarkDataset()
      expect(dataset.candidates.length).toBeGreaterThanOrEqual(30)
      expect(dataset.jobs.length).toBeGreaterThanOrEqual(20)
      expect(dataset.metadata.syntheticDataNotice).toMatch(/synthetic/i)

      const jobIds = new Set(dataset.jobs.map((j) => j.id))
      const domains = new Set()

      for (const cand of dataset.candidates) {
        domains.add(cand.domain)
        const entries = Object.entries(cand.judgments || {})
        expect(entries.length).toBeGreaterThanOrEqual(10)
        for (const [jobId, grade] of entries) {
          expect(jobIds.has(jobId)).toBe(true)
          expect([0, 1, 2, 3]).toContain(grade)
        }
      }
      expect(domains.size).toBeGreaterThanOrEqual(8)
    })

    it('produces deterministic, reproducible results where Hybrid outperforms Baseline on NDCG@10 and Recall@10', async () => {
      const run1 = await runOfflineEvaluation()
      const run2 = await runOfflineEvaluation()

      // Exact determinism
      expect(run1.baseline).toEqual(run2.baseline)
      expect(run1.hybrid).toEqual(run2.hybrid)

      // Quality gate: Hybrid outperforms keyword baseline
      expect(run1.qualityGate.ndcgImproved).toBe(true)
      expect(run1.qualityGate.recallImproved).toBe(true)
      expect(run1.qualityGate.passed).toBe(true)
      expect(run1.hybrid.ndcgAt10).toBeGreaterThan(run1.baseline.ndcgAt10)
      expect(run1.hybrid.recallAt10).toBeGreaterThan(run1.baseline.recallAt10)

      // Markdown report includes all 4 metrics and status
      const markdown = formatMarkdownReport(run1)
      expect(markdown).toContain('Precision@5')
      expect(markdown).toContain('Precision@10')
      expect(markdown).toContain('Recall@10')
      expect(markdown).toContain('NDCG@10')
      expect(markdown).toContain('PASS')
    })
  })

  // --------------------------------------------------------------------------
  // C. Online Recommendation Analytics API (Admin Only)
  // --------------------------------------------------------------------------
  describe('GET /api/admin/analytics/recommendations', () => {
    it('enforces authentication (401) and admin-only RBAC (403 for student & recruiter)', async () => {
      const unauth = await request(app).get('/api/admin/analytics/recommendations')
      expect(unauth.status).toBe(401)

      const student = await registerStudent()
      const studentRes = await request(app)
        .get('/api/admin/analytics/recommendations')
        .set('Authorization', `Bearer ${student.token}`)
      expect(studentRes.status).toBe(403)

      const recruiter = await registerRecruiter()
      const recruiterRes = await request(app)
        .get('/api/admin/analytics/recommendations')
        .set('Authorization', `Bearer ${recruiter.token}`)
      expect(recruiterRes.status).toBe(403)
    })

    it('returns safe zeroed metrics and hasData=false when no feedback records exist', async () => {
      const admin = await createAdminUser()

      const res = await request(app)
        .get('/api/admin/analytics/recommendations?range=30d')
        .set('Authorization', `Bearer ${admin.token}`)

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.meta.hasData).toBe(false)
      expect(res.body.data.meta.range).toBe('30d')
      expect(res.body.data.summary).toMatchObject({
        impressions: 0,
        clicks: 0,
        saves: 0,
        applies: 0,
        dismissals: 0,
        totalEvents: 0,
        ctr: 0,
        saveRate: 0,
        applyConversionRate: 0,
        dismissRate: 0,
      })
      expect(res.body.data.byRank).toEqual([])
      expect(res.body.data.trends).toEqual([])
    })

    it('rejects invalid range query parameters with HTTP 400', async () => {
      const admin = await createAdminUser()
      const res = await request(app)
        .get('/api/admin/analytics/recommendations?range=999d')
        .set('Authorization', `Bearer ${admin.token}`)

      expect(res.status).toBe(400)
      expect(res.body.success).toBe(false)
    })

    it('accurately aggregates impressions, clicks, saves, applies, dismissals, rates, rank breakdown, and date-range filters', async () => {
      const admin = await createAdminUser()
      const now = new Date()
      const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
      const fortyFiveDaysAgo = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000)

      // Insert 10 recent feedback events + 2 old events (45 days ago)
      await RecommendationFeedback.insertMany([
        // Recent impressions (4 total: 2 at rank 1, 2 at rank 2)
        { userId: 'u1', jobId: 'j1', impressionId: 'imp1', rankPosition: 1, matchScore: 88, action: 'impression', createdAt: now },
        { userId: 'u2', jobId: 'j1', impressionId: 'imp2', rankPosition: 1, matchScore: 91, action: 'impression', createdAt: now },
        { userId: 'u1', jobId: 'j2', impressionId: 'imp3', rankPosition: 2, matchScore: 76, action: 'impression', createdAt: twoDaysAgo },
        { userId: 'u2', jobId: 'j2', impressionId: 'imp4', rankPosition: 2, matchScore: 79, action: 'impression', createdAt: twoDaysAgo },
        // Recent clicks (2 total: 1 at rank 1, 1 at rank 2) -> CTR = 50%
        { userId: 'u1', jobId: 'j1', impressionId: 'imp1', rankPosition: 1, matchScore: 88, action: 'click', createdAt: now },
        { userId: 'u1', jobId: 'j2', impressionId: 'imp3', rankPosition: 2, matchScore: 76, action: 'click', createdAt: twoDaysAgo },
        // Recent save (1 at rank 1) -> Save Rate = 25%
        { userId: 'u1', jobId: 'j1', impressionId: 'imp1', rankPosition: 1, matchScore: 88, action: 'save', createdAt: now },
        // Recent apply (1 at rank 1) -> Apply Conversion = 25%
        { userId: 'u1', jobId: 'j1', impressionId: 'imp1', rankPosition: 1, matchScore: 88, action: 'apply', createdAt: now },
        // Recent dismiss (1 at rank 2) -> Dismiss Rate = 25%
        { userId: 'u2', jobId: 'j2', impressionId: 'imp4', rankPosition: 2, matchScore: 79, action: 'dismiss', dismissReason: 'location_mismatch', createdAt: twoDaysAgo },
        // Old events (45 days ago — excluded from 7d and 30d, included in 90d and all)
        { userId: 'u3', jobId: 'j3', impressionId: 'imp_old', rankPosition: 3, matchScore: 70, action: 'impression', createdAt: fortyFiveDaysAgo },
        { userId: 'u3', jobId: 'j3', impressionId: 'imp_old', rankPosition: 3, matchScore: 70, action: 'click', createdAt: fortyFiveDaysAgo },
      ])

      // 7d window: excludes 45-day-old records
      const res7d = await request(app)
        .get('/api/admin/analytics/recommendations?range=7d')
        .set('Authorization', `Bearer ${admin.token}`)

      expect(res7d.status).toBe(200)
      const data7d = res7d.body.data
      expect(data7d.meta.hasData).toBe(true)
      expect(data7d.summary).toMatchObject({
        impressions: 4,
        clicks: 2,
        saves: 1,
        applies: 1,
        dismissals: 1,
        totalEvents: 9,
        ctr: 50,
        saveRate: 25,
        applyConversionRate: 25,
        dismissRate: 25,
        clickToApplyRate: 50,
      })

      // Rank-wise breakdown (ranks 1 and 2)
      expect(data7d.byRank).toHaveLength(2)
      expect(data7d.byRank[0]).toMatchObject({
        rank: 1,
        impressions: 2,
        clicks: 1,
        saves: 1,
        applies: 1,
        dismissals: 0,
        ctr: 50,
        applyConversionRate: 50,
      })
      expect(data7d.byRank[1]).toMatchObject({
        rank: 2,
        impressions: 2,
        clicks: 1,
        dismissals: 1,
      })

      // Daily trends should have 2 date buckets (today & 2 days ago)
      expect(data7d.trends).toHaveLength(2)

      // "all" window: includes the 45-day-old impression & click
      const resAll = await request(app)
        .get('/api/admin/analytics/recommendations?range=all')
        .set('Authorization', `Bearer ${admin.token}`)

      expect(resAll.status).toBe(200)
      expect(resAll.body.data.summary.impressions).toBe(5)
      expect(resAll.body.data.summary.clicks).toBe(3)
      expect(resAll.body.data.summary.ctr).toBe(60)
      expect(resAll.body.data.byRank).toHaveLength(3)
    })
  })
})
