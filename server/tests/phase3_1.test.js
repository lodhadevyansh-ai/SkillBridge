import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { Application, Job } from '../src/models/index.js'
import {
  APPLICATION_STATUS,
  CANONICAL_APPLICATION_STATUSES,
} from '../src/constants/applicationStatus.js'
import {
  validateTransition,
  validateOfferDetails,
  MAX_BULK_BATCH_SIZE,
} from '../src/services/pipelineStateMachine.js'
import { normalizeLegacyApplicationStages } from '../src/db/migrations/001_normalize_application_stages.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

describe('Phase 3.1 — Advanced Recruitment Pipeline Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase31_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. State Machine Unit Tests
  // --------------------------------------------------------------------------
  describe('Pipeline State Machine Unit Tests', () => {
    it('allows all valid forward and permitted backward transitions', () => {
      const validPairs = [
        ['applied', 'screening'],
        ['applied', 'shortlisted'],
        ['screening', 'shortlisted'],
        ['screening', 'assessment'],
        ['screening', 'applied'],
        ['shortlisted', 'assessment'],
        ['shortlisted', 'interview'],
        ['shortlisted', 'screening'],
        ['assessment', 'interview'],
        ['assessment', 'shortlisted'],
        ['interview', 'offer'],
        ['interview', 'assessment'],
        ['offer', 'hired'],
        ['offer', 'interview'],
      ]

      for (const [fromStage, toStage] of validPairs) {
        const res = validateTransition({ fromStage, toStage, actorRole: 'recruiter' })
        expect(res.valid).toBe(true)
        expect(res.fromStage).toBe(fromStage)
        expect(res.toStage).toBe(toStage)
      }
    })

    it('rejects invalid transitions with HTTP 400 and code INVALID_STAGE_TRANSITION', () => {
      const invalidCases = [
        { fromStage: 'applied', toStage: 'hired' },
        { fromStage: 'applied', toStage: 'offer' },
        { fromStage: 'screening', toStage: 'hired' },
        { fromStage: 'withdrawn', toStage: 'applied' },
        { fromStage: 'withdrawn', toStage: 'screening', overrideTerminal: true, reason: 'Trying to override candidate withdrawal' },
        { fromStage: 'hired', toStage: 'applied' },
        { fromStage: 'rejected', toStage: 'interview' },
        { fromStage: 'shortlisted', toStage: 'shortlisted' },
        { fromStage: 'applied', toStage: 'totally_invalid_stage' },
        { fromStage: 'applied', toStage: 'withdrawn' }, // recruiter cannot assign withdrawn
        { fromStage: 'applied', toStage: 'rejected', reason: '' }, // missing rejection reason
        { fromStage: 'interview', toStage: 'offer', offerDetails: { salary: -500 } },
        { fromStage: 'interview', toStage: 'offer', offerDetails: { joiningDate: 'not-a-date' } },
      ]

      for (const input of invalidCases) {
        try {
          validateTransition({ actorRole: 'recruiter', ...input })
          throw new Error(`Expected transition ${input.fromStage} -> ${input.toStage} to fail`)
        } catch (err) {
          expect(err.statusCode).toBe(400)
          expect(err.code).toBe('INVALID_STAGE_TRANSITION')
        }
      }
    })

    it('supports authorized terminal override for hired/rejected with meaningful reason, and student withdrawal rules', () => {
      const reopened = validateTransition({
        fromStage: 'rejected',
        toStage: 'screening',
        actorRole: 'recruiter',
        overrideTerminal: true,
        reason: 'Candidate submitted updated portfolio after review',
      })
      expect(reopened.valid).toBe(true)
      expect(reopened.overrideTerminal).toBe(true)

      // Student withdrawal succeeds on active stages
      const withdrawn = validateTransition({
        fromStage: 'shortlisted',
        toStage: 'withdrawn',
        actorRole: 'student',
        reason: 'Accepted another opportunity',
      })
      expect(withdrawn.valid).toBe(true)
      expect(withdrawn.toStage).toBe('withdrawn')

      // Student cannot set recruiter-managed stages
      expect(() =>
        validateTransition({ fromStage: 'applied', toStage: 'hired', actorRole: 'student' })
      ).toThrow(/Students may only withdraw/)

      // Student cannot withdraw an already hired application
      expect(() =>
        validateTransition({ fromStage: 'hired', toStage: 'withdrawn', actorRole: 'student' })
      ).toThrow(/Cannot withdraw/)

      // Offer details validation preserves only supplied fields
      const offer = validateOfferDetails({ salary: 1200000, joiningDate: '2027-06-01T00:00:00.000Z' })
      expect(offer.salary).toBe(1200000)
      expect(offer.joiningDate).toBeInstanceOf(Date)
      expect(offer.expiresAt).toBeUndefined()
    })
  })

  // --------------------------------------------------------------------------
  // B. Application Model Validation Tests
  // --------------------------------------------------------------------------
  describe('Application Model Canonical Schema', () => {
    it('accepts all 9 canonical stages, rejects unknown stages, and validates offerDetails & stageHistory', async () => {
      expect(CANONICAL_APPLICATION_STATUSES).toEqual([
        'applied',
        'screening',
        'shortlisted',
        'assessment',
        'interview',
        'offer',
        'hired',
        'rejected',
        'withdrawn',
      ])

      const validApp = await Application.create({
        id: 'app-model-valid',
        jobId: 'job-model-1',
        studentId: 'stu-model-1',
        recruiterId: 'rec-model-1',
        status: APPLICATION_STATUS.ASSESSMENT,
        currentStageId: APPLICATION_STATUS.ASSESSMENT,
        offerDetails: { salary: 900000 },
        stageHistory: [
          {
            fromStage: 'applied',
            toStage: 'assessment',
            changedBy: 'rec-model-1',
            actorRole: 'recruiter',
            reason: 'Passed initial screen',
          },
        ],
      })
      expect(validApp.status).toBe('assessment')
      expect(validApp.stageHistory).toHaveLength(1)

      await expect(
        Application.create({
          id: 'app-model-invalid-stage',
          jobId: 'job-model-2',
          studentId: 'stu-model-2',
          recruiterId: 'rec-model-1',
          status: 'nonexistent_stage',
        })
      ).rejects.toThrow()

      await expect(
        Application.create({
          id: 'app-model-neg-salary',
          jobId: 'job-model-3',
          studentId: 'stu-model-3',
          recruiterId: 'rec-model-1',
          status: APPLICATION_STATUS.OFFER,
          offerDetails: { salary: -10 },
        })
      ).rejects.toThrow()
    })
  })

  // --------------------------------------------------------------------------
  // C. Single-Stage Transition API Tests
  // --------------------------------------------------------------------------
  describe('PATCH /api/recruiter/candidates/:id/stage', () => {
    it('walks an application through the full 8-stage pipeline atomically with Job stageCounters and stageHistory', async () => {
      const recruiter = await registerRecruiter({ companyName: 'Stripe' })
      const otherRecruiter = await registerRecruiter({ companyName: 'OtherCorp' })
      const { job } = await createRecruiterJob(recruiter.token, { title: 'Backend Engineer' })
      const student = await registerStudent({ fullName: 'Aarav Rao' })

      const applyRes = await request(app)
        .post(`/api/jobs/${job.id}/apply`)
        .set('Authorization', `Bearer ${student.token}`)
        .send({ resumeName: 'Aarav.pdf' })
      expect(applyRes.status).toBe(201)
      const appId = applyRes.body.data.id

      // Unauthorized recruiter blocked with 403
      const unauthRes = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${otherRecruiter.token}`)
        .send({ stage: 'screening' })
      expect(unauthRes.status).toBe(403)

      // Invalid direct jump applied -> hired blocked with 400 INVALID_STAGE_TRANSITION
      const invalidJump = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({ stage: 'hired' })
      expect(invalidJump.status).toBe(400)
      expect(invalidJump.body.code).toBe('INVALID_STAGE_TRANSITION')

      // Valid pipeline progression: applied -> screening -> shortlisted -> assessment -> interview -> offer -> hired
      const steps = [
        { stage: 'screening' },
        { stage: 'shortlisted' },
        { stage: 'assessment' },
        { stage: 'interview' },
        { stage: 'offer', offerDetails: { salary: 1800000, joiningDate: '2027-07-01T00:00:00.000Z' } },
        { stage: 'hired' },
      ]

      for (const payload of steps) {
        const res = await request(app)
          .patch(`/api/recruiter/candidates/${appId}/stage`)
          .set('Authorization', `Bearer ${recruiter.token}`)
          .send(payload)
        expect(res.status).toBe(200)
        expect(res.body.data.stage).toBe(payload.stage)
      }

      const finalApp = await Application.findOne({ id: appId }).lean()
      expect(finalApp.status).toBe('hired')
      expect(finalApp.hiredAt).toBeTruthy()
      expect(finalApp.offerDetails?.salary).toBe(1800000)
      expect(finalApp.stageHistory.length).toBe(7) // initial applied + 6 transitions

      const finalJob = await Job.findOne({ id: job.id }).lean()
      expect(finalJob.stageCounts.hired).toBe(1)
      expect(finalJob.stageCounts.applied).toBe(0)
      expect(finalJob.stageCounts.shortlisted).toBe(0)
      expect(finalJob.shortlistedCount).toBe(0)

      // Terminal stage (hired) cannot be reopened without overrideTerminal=true
      const blockedReopen = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({ stage: 'offer' })
      expect(blockedReopen.status).toBe(400)
      expect(blockedReopen.body.code).toBe('INVALID_STAGE_TRANSITION')
    })

    it('enforces rejection reason requirement and prevents recruiters from overwriting candidate-withdrawn applications', async () => {
      const recruiter = await registerRecruiter()
      const { job } = await createRecruiterJob(recruiter.token, { title: 'Frontend Dev' })
      const s1 = await registerStudent()
      const s2 = await registerStudent()

      const a1 = (
        await request(app)
          .post(`/api/jobs/${job.id}/apply`)
          .set('Authorization', `Bearer ${s1.token}`)
          .send({ resumeName: 's1.pdf' })
      ).body.data.id

      const a2 = (
        await request(app)
          .post(`/api/jobs/${job.id}/apply`)
          .set('Authorization', `Bearer ${s2.token}`)
          .send({ resumeName: 's2.pdf' })
      ).body.data.id

      // Reject without reason -> 400 INVALID_STAGE_TRANSITION
      const noReason = await request(app)
        .patch(`/api/recruiter/candidates/${a1}/stage`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({ stage: 'rejected' })
      expect(noReason.status).toBe(400)
      expect(noReason.body.code).toBe('INVALID_STAGE_TRANSITION')

      // Reject with reason -> 200 and persists rejectionReason
      const withReason = await request(app)
        .patch(`/api/recruiter/candidates/${a1}/stage`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({ stage: 'rejected', reason: 'Insufficient TypeScript experience' })
      expect(withReason.status).toBe(200)
      expect(withReason.body.data.rejectionReason).toBe('Insufficient TypeScript experience')

      // Student 2 withdraws -> recruiter cannot overwrite even with overrideTerminal=true
      const wd = await request(app)
        .post(`/api/applications/${a2}/withdraw`)
        .set('Authorization', `Bearer ${s2.token}`)
        .send({ reason: 'Took another role' })
      expect(wd.status).toBe(200)

      const overwriteWithdrawn = await request(app)
        .patch(`/api/recruiter/candidates/${a2}/stage`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({ stage: 'screening', overrideTerminal: true, reason: 'Trying to override withdrawal' })
      expect(overwriteWithdrawn.status).toBe(400)
      expect(overwriteWithdrawn.body.code).toBe('INVALID_STAGE_TRANSITION')
    })
  })

  // --------------------------------------------------------------------------
  // D. Bulk-Stage API & Cross-Recruiter IDOR Protection Tests
  // --------------------------------------------------------------------------
  describe('POST /api/recruiter/candidates/bulk-stage', () => {
    it('transitions multiple owned applications atomically and updates Job stage counters', async () => {
      const recruiter = await registerRecruiter()
      const { job } = await createRecruiterJob(recruiter.token, { title: 'Data Engineer' })
      const s1 = await registerStudent()
      const s2 = await registerStudent()

      const app1 = (
        await request(app)
          .post(`/api/jobs/${job.id}/apply`)
          .set('Authorization', `Bearer ${s1.token}`)
          .send({ resumeName: 's1.pdf' })
      ).body.data.id
      const app2 = (
        await request(app)
          .post(`/api/jobs/${job.id}/apply`)
          .set('Authorization', `Bearer ${s2.token}`)
          .send({ resumeName: 's2.pdf' })
      ).body.data.id

      const bulkRes = await request(app)
        .post('/api/recruiter/candidates/bulk-stage')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          applicationIds: [app1, app2],
          stage: 'shortlisted',
          reason: 'Top cohort resumes',
        })

      expect(bulkRes.status).toBe(200)
      expect(bulkRes.body.data.updatedCount).toBe(2)
      expect(bulkRes.body.data.stage).toBe('shortlisted')
      expect(bulkRes.body.data.updatedApplicationIds).toEqual([app1, app2])

      const updatedJob = await Job.findOne({ id: job.id }).lean()
      expect(updatedJob.stageCounts.shortlisted).toBe(2)
      expect(updatedJob.stageCounts.applied).toBe(0)
      expect(updatedJob.shortlistedCount).toBe(2)
    })

    it('rejects empty batches, oversized batches, mixed-ownership IDOR batches, and aborts atomically on any invalid transition (zero partial updates)', async () => {
      const recruiterA = await registerRecruiter({ companyName: 'Alpha' })
      const recruiterB = await registerRecruiter({ companyName: 'Beta' })
      const { job: jobA } = await createRecruiterJob(recruiterA.token, { title: 'Alpha Role' })
      const { job: jobB } = await createRecruiterJob(recruiterB.token, { title: 'Beta Role' })

      const s1 = await registerStudent()
      const s2 = await registerStudent()
      const s3 = await registerStudent()

      const appA1 = (
        await request(app)
          .post(`/api/jobs/${jobA.id}/apply`)
          .set('Authorization', `Bearer ${s1.token}`)
          .send({ resumeName: 'a1.pdf' })
      ).body.data.id
      const appA2 = (
        await request(app)
          .post(`/api/jobs/${jobA.id}/apply`)
          .set('Authorization', `Bearer ${s2.token}`)
          .send({ resumeName: 'a2.pdf' })
      ).body.data.id
      const appB1 = (
        await request(app)
          .post(`/api/jobs/${jobB.id}/apply`)
          .set('Authorization', `Bearer ${s3.token}`)
          .send({ resumeName: 'b1.pdf' })
      ).body.data.id

      // 1. Empty batch rejected (400)
      const emptyRes = await request(app)
        .post('/api/recruiter/candidates/bulk-stage')
        .set('Authorization', `Bearer ${recruiterA.token}`)
        .send({ applicationIds: [], stage: 'screening' })
      expect(emptyRes.status).toBe(400)

      // 2. Oversized batch rejected (400)
      const oversizedIds = Array.from({ length: MAX_BULK_BATCH_SIZE + 1 }, (_, i) => `app-fake-${i}`)
      const oversizedRes = await request(app)
        .post('/api/recruiter/candidates/bulk-stage')
        .set('Authorization', `Bearer ${recruiterA.token}`)
        .send({ applicationIds: oversizedIds, stage: 'screening' })
      expect(oversizedRes.status).toBe(400)

      // 3. Mixed ownership batch (Recruiter A valid ID + Recruiter B unauthorized ID) -> 403 & ZERO partial updates
      const mixedOwnerRes = await request(app)
        .post('/api/recruiter/candidates/bulk-stage')
        .set('Authorization', `Bearer ${recruiterA.token}`)
        .send({ applicationIds: [appA1, appB1], stage: 'screening' })
      expect(mixedOwnerRes.status).toBe(403)
      expect((await Application.findOne({ id: appA1 }).lean()).status).toBe('applied')
      expect((await Application.findOne({ id: appB1 }).lean()).status).toBe('applied')

      // 4. Atomic all-or-nothing: reject appA2 first (terminal), then attempt bulk [appA1, appA2] -> screening
      await request(app)
        .patch(`/api/recruiter/candidates/${appA2}/stage`)
        .set('Authorization', `Bearer ${recruiterA.token}`)
        .send({ stage: 'rejected', reason: 'Not a fit for this cycle' })

      const partialFailRes = await request(app)
        .post('/api/recruiter/candidates/bulk-stage')
        .set('Authorization', `Bearer ${recruiterA.token}`)
        .send({ applicationIds: [appA1, appA2], stage: 'screening' })
      expect(partialFailRes.status).toBe(400)
      expect(partialFailRes.body.code).toBe('INVALID_STAGE_TRANSITION')

      // appA1 MUST still be 'applied' (zero partial update!)
      expect((await Application.findOne({ id: appA1 }).lean()).status).toBe('applied')
      expect((await Application.findOne({ id: appA2 }).lean()).status).toBe('rejected')
    })
  })

  // --------------------------------------------------------------------------
  // E. Legacy Application Status Migration Tests
  // --------------------------------------------------------------------------
  describe('Migration 001 — Normalize Legacy Application Stages', () => {
    it('supports dry-run, migrates legacy statuses idempotently, preserves existing history, and reports unknown statuses without corrupting them', async () => {
      const existingHistory = [
        {
          fromStage: null,
          toStage: 'shortlisted',
          changedBy: 'rec-1',
          actorRole: 'recruiter',
          reason: 'Pre-existing entry',
          overrideTerminal: false,
          timestamp: new Date('2026-10-01T00:00:00.000Z'),
        },
      ]

      // Bypass Mongoose setters via raw collection insertMany to simulate legacy production data
      await Application.collection.insertMany([
        { id: 'mig-1', jobId: 'j1', studentId: 's1', recruiterId: 'r1', status: 'in-review', appliedAt: new Date('2026-09-01') },
        { id: 'mig-2', jobId: 'j1', studentId: 's2', recruiterId: 'r1', status: 'Applied', appliedAt: new Date('2026-09-02') },
        { id: 'mig-3', jobId: 'j1', studentId: 's3', recruiterId: 'r1', status: 'Shortlisted', stageHistory: existingHistory, appliedAt: new Date('2026-09-03') },
        { id: 'mig-4', jobId: 'j1', studentId: 's4', recruiterId: 'r1', status: 'MysteryLegacyStatus', appliedAt: new Date('2026-09-04') },
      ])

      // 1. Dry-run makes zero database writes
      const drySummary = await normalizeLegacyApplicationStages({ dryRun: true, silent: true })
      expect(drySummary.totalScanned).toBe(4)
      expect(drySummary.migratedCount).toBe(3)
      expect(drySummary.unknownStatusCount).toBe(1)
      expect(drySummary.unknownRecords[0]).toMatchObject({ id: 'mig-4', rawStatus: 'MysteryLegacyStatus' })
      expect((await Application.collection.findOne({ id: 'mig-1' })).status).toBe('in-review')

      // 2. Actual execution migrates canonical keys & preserves existing history
      const execSummary = await normalizeLegacyApplicationStages({ dryRun: false, silent: true })
      expect(execSummary.migratedCount).toBe(3)
      expect(execSummary.historyInitializedCount).toBe(2) // mig-1 & mig-2; mig-3 already had history
      expect(execSummary.unknownStatusCount).toBe(1)

      const doc1 = await Application.collection.findOne({ id: 'mig-1' })
      const doc2 = await Application.collection.findOne({ id: 'mig-2' })
      const doc3 = await Application.collection.findOne({ id: 'mig-3' })
      const doc4 = await Application.collection.findOne({ id: 'mig-4' })

      expect(doc1.status).toBe('screening')
      expect(doc1.currentStageId).toBe('screening')
      expect(doc1.stageHistory).toHaveLength(1)

      expect(doc2.status).toBe('applied')
      expect(doc3.status).toBe('shortlisted')
      expect(doc3.stageHistory).toHaveLength(1)
      expect(doc3.stageHistory[0].reason).toBe('Pre-existing entry')

      // Unknown status untouched
      expect(doc4.status).toBe('MysteryLegacyStatus')

      // 3. Idempotent second run makes 0 changes
      const secondRun = await normalizeLegacyApplicationStages({ dryRun: false, silent: true })
      expect(secondRun.migratedCount).toBe(0)
      expect(secondRun.alreadyCanonical).toBe(3)
      expect(secondRun.unknownStatusCount).toBe(1)
    })
  })
})
