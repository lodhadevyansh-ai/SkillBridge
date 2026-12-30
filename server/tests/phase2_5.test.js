import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { Job, Application, RecommendationFeedback } from '../src/models/index.js'
import {
  calculateFreshnessScore,
  calculateBehavioralScore,
  calculateDismissalPenalty,
  clearAllRecommendationCaches,
} from '../src/services/recommendationService.js'
import { seedSkills } from '../src/db/seedSkills.js'
import { refreshTaxonomyCache } from '../src/services/skillTaxonomyService.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter } from './helpers.js'

describe('Phase 2.5 — Personalized Job Recommendation Engine Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase25_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
    clearAllRecommendationCaches()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. RecommendationFeedback Model Validation
  // --------------------------------------------------------------------------
  describe('RecommendationFeedback Model Integrity', () => {
    it('enforces valid actions, rank bounds, matchScore bounds, and deduplicates impressions', async () => {
      const created = await RecommendationFeedback.create({
        userId: 'stu_1',
        jobId: 'job_1',
        impressionId: 'imp_abc123',
        rankPosition: 1,
        matchScore: 88,
        action: 'impression',
      })
      expect(created.action).toBe('impression')

      // Duplicate impression for same (userId, impressionId, jobId, action) rejected by unique index
      await expect(
        RecommendationFeedback.create({
          userId: 'stu_1',
          jobId: 'job_1',
          impressionId: 'imp_abc123',
          rankPosition: 1,
          matchScore: 88,
          action: 'impression',
        })
      ).rejects.toThrow()

      // Invalid action rejected
      await expect(
        RecommendationFeedback.create({
          userId: 'stu_1',
          jobId: 'job_2',
          impressionId: 'imp_abc123',
          rankPosition: 1,
          action: 'invalid_action',
        })
      ).rejects.toThrow()

      // Invalid rankPosition rejected
      await expect(
        RecommendationFeedback.create({
          userId: 'stu_1',
          jobId: 'job_3',
          impressionId: 'imp_abc123',
          rankPosition: 0,
          action: 'click',
        })
      ).rejects.toThrow()
    })
  })

  // --------------------------------------------------------------------------
  // B. Unit Tests: Freshness Decay, Behavioral Boost & Dismissal Penalty
  // --------------------------------------------------------------------------
  describe('Ranking Factor Functions', () => {
    it('computes bounded exponential freshness decay and handles missing/future timestamps safely', () => {
      const now = new Date('2026-12-30T00:00:00.000Z')
      const brandNew = calculateFreshnessScore({ createdAt: new Date('2026-12-30T00:00:00.000Z') }, now)
      const twoWeeksOld = calculateFreshnessScore({ createdAt: new Date('2026-12-16T00:00:00.000Z') }, now)
      const oldJob = calculateFreshnessScore({ createdAt: new Date('2026-10-01T00:00:00.000Z') }, now)
      const futureJob = calculateFreshnessScore({ createdAt: new Date('2027-06-01T00:00:00.000Z') }, now)
      const missingDate = calculateFreshnessScore({}, now)

      expect(brandNew).toBe(100)
      expect(twoWeeksOld).toBe(50) // 14-day half-life
      expect(oldJob).toBeLessThan(15)
      expect(futureJob).toBe(100) // Clamped safely
      expect(missingDate).toBe(50)
    })

    it('applies bounded behavioral boost and only penalizes repeated (>= 2) dismissal patterns', () => {
      const interactedJobsMap = new Map([
        ['j_saved', { id: 'j_saved', skills: ['React', 'TypeScript'], arrangement: 'Remote' }],
        ['j_dis_1', { id: 'j_dis_1', skills: ['PHP', 'Laravel'], arrangement: 'On-site' }],
        ['j_dis_2', { id: 'j_dis_2', skills: ['PHP', 'MySQL'], arrangement: 'On-site' }],
      ])

      const boost = calculateBehavioralScore(
        { id: 'j_cand', skills: ['React', 'TypeScript'], arrangement: 'Remote' },
        { savedJobIds: new Set(['j_saved']), interactedJobsMap }
      )
      expect(boost).toBeGreaterThan(40)

      // Single dismissal does NOT penalize other jobs
      const singleDismissPenalty = calculateDismissalPenalty(
        { id: 'j_other_php', skills: ['PHP'] },
        { dismissedJobIds: new Set(['j_dis_1']), interactedJobsMap }
      )
      expect(singleDismissPenalty).toBe(0)

      // Two dismissals sharing 'PHP' apply modest capped penalty
      const repeatedDismissPenalty = calculateDismissalPenalty(
        { id: 'j_other_php', skills: ['PHP'] },
        { dismissedJobIds: new Set(['j_dis_1', 'j_dis_2']), interactedJobsMap }
      )
      expect(repeatedDismissPenalty).toBeGreaterThan(0)
      expect(repeatedDismissPenalty).toBeLessThanOrEqual(15)
    })
  })

  // --------------------------------------------------------------------------
  // C. End-to-End Personalized Ranking, Cold-Start, Exclusions & Feedback API
  // --------------------------------------------------------------------------
  describe('GET /api/student/recommendations & POST /api/student/recommendations/:jobId/feedback', () => {
    beforeEach(async () => {
      await seedSkills({ silent: true })
      await refreshTaxonomyCache()
    })

    it('personalizes rankings per student, excludes applied/dismissed/inactive/expired jobs, and validates feedback ownership & anti-tampering', async () => {
      const frontendStudent = await registerStudent({ fullName: 'Frontend Student' })
      const backendStudent = await registerStudent({ fullName: 'Backend Student' })
      const coldStartStudent = await registerStudent({ fullName: 'Brand New Student' })
      const recruiter = await registerRecruiter({ fullName: 'Hiring Recruiter' })

      // Populate distinct profiles
      await request(app)
        .put('/api/student/profile')
        .set('Authorization', `Bearer ${frontendStudent.token}`)
        .send({
          headline: 'React Frontend Engineer',
          skills: ['React', 'TypeScript', 'Tailwind CSS', 'Next.js'],
          location: 'Bengaluru, India',
        })

      await request(app)
        .put('/api/student/profile')
        .set('Authorization', `Bearer ${backendStudent.token}`)
        .send({
          headline: 'Python & PostgreSQL Backend Engineer',
          skills: ['Python', 'Django', 'PostgreSQL', 'Docker'],
          location: 'Bengaluru, India',
        })

      // Seed active, inactive, and expired jobs
      await Job.create([
        {
          id: 'job_fe_1',
          title: 'React Frontend Developer',
          company: 'UI Labs',
          recruiterId: recruiter.user.id,
          type: 'Full-time',
          arrangement: 'Remote',
          location: 'Bengaluru, India',
          skills: ['React', 'TypeScript', 'Tailwind CSS'],
          status: 'Active',
        },
        {
          id: 'job_be_1',
          title: 'Python Backend Engineer',
          company: 'DataCore',
          recruiterId: recruiter.user.id,
          type: 'Full-time',
          arrangement: 'Remote',
          location: 'Bengaluru, India',
          skills: ['Python', 'Django', 'PostgreSQL'],
          status: 'Active',
        },
        {
          id: 'job_closed_1',
          title: 'Closed React Role',
          company: 'OldCo',
          recruiterId: recruiter.user.id,
          type: 'Full-time',
          arrangement: 'Remote',
          location: 'Remote',
          skills: ['React'],
          status: 'Closed',
        },
        {
          id: 'job_expired_1',
          title: 'Expired React Role',
          company: 'PastCo',
          recruiterId: recruiter.user.id,
          type: 'Full-time',
          arrangement: 'Remote',
          location: 'Remote',
          skills: ['React'],
          status: 'Active',
          closesOn: '2020-01-01',
        },
      ])

      // Recruiter cannot access student recommendations (403)
      const recBlocked = await request(app)
        .get('/api/student/recommendations')
        .set('Authorization', `Bearer ${recruiter.token}`)
      expect(recBlocked.status).toBe(403)

      // 1. Cold-start student gets active jobs, cold_start mode, null matchScore (never fabricated!), and profile prompt
      const coldRes = await request(app)
        .get('/api/student/recommendations')
        .set('Authorization', `Bearer ${coldStartStudent.token}`)
      expect(coldRes.status).toBe(200)
      expect(coldRes.body.data.recommendationMode).toBe('cold_start')
      expect(coldRes.body.data.profileCompletionPrompt).toBe(true)
      expect(coldRes.body.data.recommendations.length).toBe(2)
      expect(coldRes.body.data.recommendations[0].matchScore).toBeNull()

      // 2. Personalized ranking differs accurately per student & excludes closed/expired jobs
      const feRes = await request(app)
        .get('/api/student/recommendations')
        .set('Authorization', `Bearer ${frontendStudent.token}`)
      expect(feRes.status).toBe(200)
      expect(feRes.body.data.recommendationMode).toBe('personalized')
      expect(feRes.body.data.recommendations.map((r) => r.job.id)).toEqual(['job_fe_1', 'job_be_1'])
      expect(feRes.body.data.recommendations[0].reasons.length).toBeGreaterThan(0)
      expect(JSON.stringify(feRes.body)).not.toContain('jobEmbedding')
      expect(JSON.stringify(feRes.body)).not.toContain('profileEmbedding')

      const beRes = await request(app)
        .get('/api/student/recommendations')
        .set('Authorization', `Bearer ${backendStudent.token}`)
      expect(beRes.status).toBe(200)
      expect(beRes.body.data.recommendations.map((r) => r.job.id)).toEqual(['job_be_1', 'job_fe_1'])

      // 3. Feedback validation & anti-tampering
      const topRec = feRes.body.data.recommendations[0]
      const secondRec = feRes.body.data.recommendations[1]

      // Cross-student impression reuse blocked (400 INVALID_IMPRESSION)
      const crossFeedback = await request(app)
        .post(`/api/student/recommendations/${topRec.job.id}/feedback`)
        .set('Authorization', `Bearer ${backendStudent.token}`)
        .send({
          impressionId: topRec.impressionId,
          rankPosition: 1,
          action: 'dismiss',
        })
      expect(crossFeedback.status).toBe(400)

      // Client tampering matchScore to 100 is ignored (server impression score is stored)
      const clickFeedback = await request(app)
        .post(`/api/student/recommendations/${topRec.job.id}/feedback`)
        .set('Authorization', `Bearer ${frontendStudent.token}`)
        .send({
          impressionId: topRec.impressionId,
          rankPosition: 1,
          matchScore: 99,
          action: 'click',
        })
      expect(clickFeedback.status).toBe(201)
      expect(clickFeedback.body.data.matchScore).toBe(topRec.matchScore)

      // Dismissing job_be_1 removes it from subsequent recommendations immediately
      const dismissRes = await request(app)
        .post(`/api/student/recommendations/${secondRec.job.id}/feedback`)
        .set('Authorization', `Bearer ${frontendStudent.token}`)
        .send({
          impressionId: secondRec.impressionId,
          rankPosition: secondRec.rankPosition,
          action: 'dismiss',
          reason: 'not_relevant',
        })
      expect(dismissRes.status).toBe(201)
      expect(dismissRes.body.data.dismissReason).toBe('not_relevant')

      const afterDismiss = await request(app)
        .get('/api/student/recommendations')
        .set('Authorization', `Bearer ${frontendStudent.token}`)
      expect(afterDismiss.body.data.recommendations.map((r) => r.job.id)).toEqual(['job_fe_1'])

      // Applying to job_fe_1 excludes it from subsequent recommendations
      await Application.create({
        id: 'app_fe_1',
        studentId: frontendStudent.user.id,
        jobId: 'job_fe_1',
        recruiterId: recruiter.user.id,
        jobTitle: 'React Frontend Developer',
        company: 'UI Labs',
        resumeName: 'Resume.pdf',
        status: 'applied',
      })
      clearAllRecommendationCaches()

      const afterApply = await request(app)
        .get('/api/student/recommendations')
        .set('Authorization', `Bearer ${frontendStudent.token}`)
      expect(afterApply.body.data.recommendations).toEqual([])
    })
  })
})
