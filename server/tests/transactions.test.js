import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import {
  User,
  Job,
  Application,
  Notification,
  StudentProfile,
  RefreshToken,
} from '../src/models/index.js'
import { withTransaction } from '../src/utils/withTransaction.js'
import { APPLICATION_STATUS } from '../src/constants/applicationStatus.js'
import {
  assertSafeTestUri,
  connectTestDatabase,
  clearTestDatabase,
  disconnectTestDatabase,
} from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

describe('Backend MongoDB ACID Transaction & Rollback Suite (MongoMemoryReplSet)', () => {
  beforeAll(async () => {
    await connectTestDatabase('transactions_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('refuses to connect tests to any non-local / Atlas MongoDB URI', () => {
    expect(() =>
      assertSafeTestUri('mongodb+srv://user:pass@cluster0.mongodb.net/skillbridge')
    ).toThrow(/TEST SAFETY ERROR/)
    expect(() => assertSafeTestUri('')).toThrow(/TEST SAFETY ERROR/)
  })

  it('commits applyToJob atomically, blocks duplicates, and rolls back completely on mid-transaction failure', async () => {
    const recruiter = await registerRecruiter()
    const { job } = await createRecruiterJob(recruiter.token, { title: 'ACID Test Role' })
    const student = await registerStudent()

    // 1. Atomic commit via real HTTP endpoint
    const okRes = await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ resumeName: 'Student_CV.pdf' })
    expect(okRes.status).toBe(201)

    const jobAfterCommit = await Job.findOne({ id: job.id }).lean()
    expect(jobAfterCommit.applicantsCount).toBe(1)
    expect(await Application.countDocuments({ jobId: job.id, studentId: student.user.id })).toBe(1)
    expect(await Notification.countDocuments({ userId: student.user.id })).toBe(1)

    // 2. Duplicate application rejected with 409 without mutating applicantsCount
    const dupRes = await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ resumeName: 'Student_CV.pdf' })
    expect(dupRes.status).toBe(409)
    expect((await Job.findOne({ id: job.id }).lean()).applicantsCount).toBe(1)

    // 3. Mid-transaction failure rolls back Application + Job counter + Notification
    const student2 = await registerStudent()
    await expect(
      withTransaction(
        async (session) => {
          await Application.create(
            [
              {
                id: 'app-rollback-test',
                jobId: job.id,
                studentId: student2.user.id,
                recruiterId: recruiter.user.id,
                status: APPLICATION_STATUS.SCREENING,
                resumeName: 'Rollback.pdf',
              },
            ],
            { session }
          )
          await Job.updateOne({ id: job.id }, { $inc: { applicantsCount: 1 } }, { session })
          await Notification.create(
            [
              {
                id: 'notif-rollback-test',
                userId: student2.user.id,
                type: 'application',
                title: 'Should Roll Back',
                message: 'Must not persist',
              },
            ],
            { session }
          )
          throw new Error('SIMULATED_MID_TX_FAILURE')
        },
        { allowStandaloneFallback: false }
      )
    ).rejects.toThrow('SIMULATED_MID_TX_FAILURE')

    // Inspect MongoDB after rollback: ZERO partial writes
    expect(await Application.findOne({ id: 'app-rollback-test' })).toBeNull()
    expect(await Notification.findOne({ id: 'notif-rollback-test' })).toBeNull()
    expect((await Job.findOne({ id: job.id }).lean()).applicantsCount).toBe(1)
  })

  it('executes updateCandidateStage and withdrawApplication atomically with counter consistency and rollback', async () => {
    const recruiter = await registerRecruiter()
    const { job } = await createRecruiterJob(recruiter.token, { title: 'Pipeline ACID Role' })
    const student = await registerStudent()

    const applyRes = await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ resumeName: 'Candidate.pdf' })
    const appId = (applyRes.body.data || applyRes.body.application).id

    // Shortlist twice -> shortlistedCount must be 1 (no duplicate increment)
    await request(app)
      .patch(`/api/recruiter/candidates/${appId}/stage`)
      .set('Authorization', `Bearer ${recruiter.token}`)
      .send({ stage: 'shortlisted' })
    await request(app)
      .patch(`/api/recruiter/candidates/${appId}/stage`)
      .set('Authorization', `Bearer ${recruiter.token}`)
      .send({ stage: 'shortlisted' })

    expect((await Job.findOne({ id: job.id }).lean()).shortlistedCount).toBe(1)

    // Mid-transaction failure during stage update rolls back both Application and Job counter
    await expect(
      withTransaction(
        async (session) => {
          await Application.updateOne(
            { id: appId },
            { $set: { status: APPLICATION_STATUS.REJECTED } },
            { session }
          )
          await Job.updateOne({ id: job.id }, { $inc: { shortlistedCount: -1 } }, { session })
          throw new Error('SIMULATED_STAGE_FAILURE')
        },
        { allowStandaloneFallback: false }
      )
    ).rejects.toThrow('SIMULATED_STAGE_FAILURE')

    expect((await Application.findOne({ id: appId }).lean()).status).toBe(APPLICATION_STATUS.SHORTLISTED)
    expect((await Job.findOne({ id: job.id }).lean()).shortlistedCount).toBe(1)

    // Withdraw application decrements both applicantsCount and shortlistedCount cleanly
    const withdrawRes = await request(app)
      .post(`/api/applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ reason: 'Changed mind' })
    expect(withdrawRes.status).toBe(200)

    const jobAfterWithdraw = await Job.findOne({ id: job.id }).lean()
    expect(jobAfterWithdraw.applicantsCount).toBe(0)
    expect(jobAfterWithdraw.shortlistedCount).toBe(0)
  })

  it('executes deleteAccount transactionally and rolls back cleanly if a mid-delete failure occurs', async () => {
    const recruiter = await registerRecruiter()
    const { job } = await createRecruiterJob(recruiter.token, { title: 'Delete Account Role' })
    const student = await registerStudent({ fullName: 'To Be Deleted' })

    await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ resumeName: 'DeleteMe.pdf' })

    // 1. Mid-transaction rollback check for multi-collection account deletion
    await expect(
      withTransaction(
        async (session) => {
          await StudentProfile.deleteOne({ userId: student.user.id }, { session })
          await RefreshToken.deleteMany({ userId: student.user.id }, { session })
          await User.deleteOne({ id: student.user.id }, { session })
          throw new Error('SIMULATED_DELETE_FAILURE')
        },
        { allowStandaloneFallback: false }
      )
    ).rejects.toThrow('SIMULATED_DELETE_FAILURE')

    // All records must still exist after rollback
    expect(await User.findOne({ id: student.user.id })).not.toBeNull()
    expect(await StudentProfile.findOne({ userId: student.user.id })).not.toBeNull()
    expect(await RefreshToken.countDocuments({ userId: student.user.id })).toBeGreaterThanOrEqual(1)

    // 2. Real HTTP DELETE /api/auth/account commits cleanly across collections
    const deleteRes = await request(app)
      .delete('/api/auth/account')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ password: student.password, confirmation: 'DELETE' })
    expect(deleteRes.status).toBe(200)

    expect(await User.findOne({ id: student.user.id })).toBeNull()
    expect(await StudentProfile.findOne({ userId: student.user.id })).toBeNull()
    expect(await RefreshToken.countDocuments({ userId: student.user.id, isRevoked: false })).toBe(0)
  })
})
