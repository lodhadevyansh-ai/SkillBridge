import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'fs'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'

function detectLocalMongod() {
  if (process.env.MONGOMS_SYSTEM_BINARY && fs.existsSync(process.env.MONGOMS_SYSTEM_BINARY)) {
    return process.env.MONGOMS_SYSTEM_BINARY
  }
  const candidates = [
    'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    '/usr/bin/mongod',
    '/usr/local/bin/mongod',
  ]
  return candidates.find((p) => fs.existsSync(p))
}
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import {
  User,
  Job,
  Application,
  Notification,
  AuditLog,
  StudentProfile,
  RefreshToken,
} from '../src/models/index.js'
import { synchronizeAllIndexes } from '../src/scripts/syncIndexes.js'
import { withTransaction, isUnsupportedTransactionError } from '../src/utils/withTransaction.js'
import { parsePagination, buildPaginationMeta, MAX_LIMIT } from '../src/utils/pagination.js'
import { studentStore } from '../src/db/studentStore.js'
import { recruiterStore } from '../src/db/recruiterStore.js'
import { jobStore } from '../src/db/jobStore.js'
import { APPLICATION_STATUS } from '../src/constants/applicationStatus.js'

function hasStage(plan, stageName) {
  if (!plan || typeof plan !== 'object') return false
  if (plan.stage === stageName) return true
  return (
    hasStage(plan.inputStage, stageName) ||
    hasStage(plan.winningPlan, stageName) ||
    (Array.isArray(plan.inputStages) && plan.inputStages.some((s) => hasStage(s, stageName)))
  )
}

function extractIndexName(plan) {
  if (!plan || typeof plan !== 'object') return null
  if (plan.indexName) return plan.indexName
  return (
    extractIndexName(plan.inputStage) ||
    extractIndexName(plan.winningPlan) ||
    (Array.isArray(plan.inputStages)
      ? plan.inputStages.map(extractIndexName).find(Boolean) || null
      : null)
  )
}

describe('Phase 1.3 — Database Optimization, Transactions & Explain() Suite', () => {
  let replSet
  const originalMongoUri = process.env.MONGODB_URI

  beforeAll(async () => {
    const systemBinary = detectLocalMongod()
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      ...(systemBinary ? { binary: { systemBinary } } : {}),
    })
    process.env.MONGODB_URI = replSet.getUri('skillbridge_phase13_test')
    await connectDatabase()
    await synchronizeAllIndexes({ dryRun: false })
  }, 60000)

  afterAll(async () => {
    await disconnectDatabase()
    if (replSet) {
      await replSet.stop()
    }
    if (originalMongoUri !== undefined) {
      process.env.MONGODB_URI = originalMongoUri
    } else {
      delete process.env.MONGODB_URI
    }
  }, 30000)

  // --------------------------------------------------------------------------
  // 1. COMPOUND INDEXES & INDEX SYNCHRONIZATION
  // --------------------------------------------------------------------------
  describe('Compound Indexes & Production Index Synchronization', () => {
    it('verifies all required ESR compound indexes and unique constraints exist on schemas', () => {
      const jobIndexes = Job.schema.indexes().map(([fields]) => fields)
      expect(jobIndexes).toContainEqual({
        status: 1,
        type: 1,
        arrangement: 1,
        minSalary: -1,
        createdAt: -1,
      })
      expect(jobIndexes).toContainEqual({ skills: 1, status: 1 })
      expect(jobIndexes).toContainEqual({ recruiterId: 1, createdAt: -1 })
      expect(jobIndexes).toContainEqual({ status: 1, recruiterId: 1 })
      expect(jobIndexes).toContainEqual({ company: 1, status: 1 })

      const appIndexes = Application.schema.indexes()
      expect(
        appIndexes.some(([f, opts]) => f.studentId === 1 && f.jobId === 1 && opts?.unique === true)
      ).toBe(true)
      expect(appIndexes.map(([f]) => f)).toContainEqual({ jobId: 1, status: 1, appliedAt: -1 })
      expect(appIndexes.map(([f]) => f)).toContainEqual({ studentId: 1, appliedAt: -1 })

      const auditIndexes = AuditLog.schema.indexes().map(([f]) => f)
      expect(auditIndexes).toContainEqual({ targetType: 1, targetId: 1, timestamp: -1 })
      expect(auditIndexes).toContainEqual({ action: 1, timestamp: -1 })

      const userIndexes = User.schema.indexes().map(([f]) => f)
      expect(userIndexes).toContainEqual({ role: 1, status: 1, createdAt: -1 })
    })

    it('runs synchronizeAllIndexes in dry-run and live mode idempotently', async () => {
      const dryReport = await synchronizeAllIndexes({ dryRun: true })
      expect(dryReport.length).toBeGreaterThanOrEqual(10)
      expect(dryReport.every((r) => r.synced === false)).toBe(true)

      const liveReport = await synchronizeAllIndexes({ dryRun: false })
      expect(liveReport.every((r) => r.synced === true)).toBe(true)

      // Second run is completely idempotent (0 to create, 0 to drop)
      const repeatReport = await synchronizeAllIndexes({ dryRun: true })
      expect(repeatReport.every((r) => r.toCreate.length === 0 && r.toDrop.length === 0)).toBe(true)
    })
  })

  // --------------------------------------------------------------------------
  // 2. MONGODB ACID TRANSACTIONS & ROLLBACK VERIFICATION
  // --------------------------------------------------------------------------
  describe('MongoDB ACID Transactions & Counter Consistency', () => {
    it('commits applyToJob atomically and rolls back completely if a mid-transaction error occurs', async () => {
      const jobId = 'job_tx_1'
      const studentId = 'usr_tx_student_1'
      const recruiterId = 'usr_tx_recruiter_1'

      await Job.create({
        id: jobId,
        title: 'Backend Engineer',
        company: 'Acme Cloud',
        recruiterId,
        type: 'Full-time',
        arrangement: 'Remote',
        location: 'Remote',
        minSalary: 1200000,
        skills: ['Node.js', 'MongoDB'],
        status: 'Active',
        applicantsCount: 0,
        shortlistedCount: 0,
      })

      // 1. Mid-transaction rollback verification
      await expect(
        withTransaction(async (session) => {
          await Application.create(
            [
              {
                id: 'app_tx_rollback',
                jobId,
                studentId,
                recruiterId,
                jobTitle: 'Backend Engineer',
                company: 'Acme Cloud',
                status: APPLICATION_STATUS.SCREENING,
              },
            ],
            { session }
          )
          await Job.updateOne({ id: jobId }, { $inc: { applicantsCount: 1 } }, { session })
          throw new Error('Simulated notification write failure')
        })
      ).rejects.toThrow('Simulated notification write failure')

      // Verify BOTH writes rolled back cleanly
      const rolledBackApp = await Application.findOne({ id: 'app_tx_rollback' }).lean()
      const jobAfterRollback = await Job.findOne({ id: jobId }).lean()
      expect(rolledBackApp).toBeNull()
      expect(jobAfterRollback.applicantsCount).toBe(0)

      // 2. Successful transactional applyToJob
      const createdApp = await studentStore.applyToJob(
        studentId,
        { id: jobId, title: 'Backend Engineer', company: 'Acme Cloud', recruiterId },
        { resumeName: 'resume.pdf' }
      )
      expect(createdApp.id).toBeDefined()

      const jobAfterApply = await Job.findOne({ id: jobId }).lean()
      expect(jobAfterApply.applicantsCount).toBe(1)

      // 3. Stage update: entering shortlisted increments once; repeated shortlisted does NOT double-increment; leaving decrements
      await recruiterStore.updateCandidateStage(recruiterId, createdApp.id, 'shortlisted', 'Strong fit', 'Lead')
      expect((await Job.findOne({ id: jobId }).lean()).shortlistedCount).toBe(1)

      await recruiterStore.updateCandidateStage(recruiterId, createdApp.id, 'shortlisted', 'Duplicate submit', 'Lead')
      expect((await Job.findOne({ id: jobId }).lean()).shortlistedCount).toBe(1)

      await recruiterStore.updateCandidateStage(recruiterId, createdApp.id, 'interview', 'Round 1', 'Lead')
      expect((await Job.findOne({ id: jobId }).lean()).shortlistedCount).toBe(0)

      // 4. Transactional withdrawal decrements applicantsCount cleanly and blocks repeat withdrawal
      await studentStore.withdrawApplication(studentId, createdApp.id, 'Accepted another offer')
      expect((await Job.findOne({ id: jobId }).lean()).applicantsCount).toBe(0)

      await expect(
        studentStore.withdrawApplication(studentId, createdApp.id, 'Duplicate withdraw')
      ).rejects.toThrow(/already been withdrawn/i)
    })

    it('detects standalone MongoDB transaction error accurately', () => {
      const standaloneErr = new Error(
        'Transaction numbers are only allowed on a replica set member or mongos'
      )
      standaloneErr.code = 20
      expect(isUnsupportedTransactionError(standaloneErr)).toBe(true)
      expect(isUnsupportedTransactionError(new Error('Normal validation error'))).toBe(false)
    })
  })

  // --------------------------------------------------------------------------
  // 3. PAGINATION NORMALIZATION & MAX_LIMIT = 50
  // --------------------------------------------------------------------------
  describe('Consistent Pagination Standards (MAX_LIMIT = 50)', () => {
    it('enforces defaults, clamps limit at 50, handles invalid/negative values, and computes metadata', () => {
      expect(MAX_LIMIT).toBe(50)
      expect(parsePagination({})).toEqual({ page: 1, limit: 10, skip: 0 })
      expect(parsePagination({ page: -3, limit: 'invalid' })).toEqual({ page: 1, limit: 10, skip: 0 })
      expect(parsePagination({ page: '2', limit: '500' })).toEqual({ page: 2, limit: 50, skip: 50 })

      expect(buildPaginationMeta({ page: 1, limit: 10, total: 0 })).toEqual({
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasPrev: false,
        hasNext: false,
        startIndex: 0,
        endIndex: 0,
      })

      expect(buildPaginationMeta({ page: 2, limit: 10, total: 25 })).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
        hasPrev: true,
        hasNext: true,
        startIndex: 11,
        endIndex: 20,
      })
    })
  })

  // --------------------------------------------------------------------------
  // 4. SOFT-DELETE & ARCHIVAL POLICIES
  // --------------------------------------------------------------------------
  describe('Soft-Delete & Archival Policies', () => {
    it('soft-archives jobs with applications, excludes them from public listings, and blocks new applications', async () => {
      const recId = 'usr_arch_rec_1'
      const jobId = 'job_arch_1'

      await Job.create({
        id: jobId,
        title: 'Platform Engineer',
        company: 'ArchiveCorp',
        recruiterId: recId,
        type: 'Full-time',
        arrangement: 'Remote',
        location: 'Remote',
        status: 'Active',
      })

      await Application.create({
        id: 'app_arch_1',
        jobId,
        studentId: 'usr_arch_st_1',
        recruiterId: recId,
        jobTitle: 'Platform Engineer',
        company: 'ArchiveCorp',
        status: APPLICATION_STATUS.APPLIED,
      })

      // Deleting a job that has applications soft-archives it instead of hard-deleting
      const delRes = await recruiterStore.deleteJob(recId, jobId)
      expect(delRes.archived).toBe(true)

      const archivedDoc = await Job.findOne({ id: jobId }).lean()
      expect(archivedDoc.isArchived).toBe(true)
      expect(archivedDoc.deletedAt).toBeTruthy()
      expect(archivedDoc.status).toBe('Closed')

      // Excluded from public active jobs
      const publicJobs = await jobStore.getAllJobs()
      expect(publicJobs.some((j) => j.id === jobId)).toBe(false)

      // Blocked from accepting new applications
      await expect(
        studentStore.applyToJob(
          'usr_arch_st_2',
          { id: jobId, title: 'Platform Engineer', company: 'ArchiveCorp', recruiterId: recId },
          { resumeName: 'cv.pdf' }
        )
      ).rejects.toThrow(/archived or closed/i)
    })
  })

  // --------------------------------------------------------------------------
  // 5. EXPLAIN("executionStats") — REAL IXSCAN VERIFICATION
  // --------------------------------------------------------------------------
  describe('Query Plan Verification with explain("executionStats")', () => {
    beforeAll(async () => {
      const now = Date.now()
      const jobs = Array.from({ length: 60 }, (_, i) => ({
        id: `job_perf_${i}`,
        title: `Engineer Role ${i}`,
        company: i % 2 === 0 ? 'TechAlpha' : 'TechBeta',
        recruiterId: i % 3 === 0 ? 'rec_perf_1' : 'rec_perf_2',
        type: i % 2 === 0 ? 'Full-time' : 'Internship',
        arrangement: i % 3 === 0 ? 'Remote' : 'Hybrid',
        location: 'Bengaluru',
        minSalary: 500000 + i * 10000,
        skills: i % 2 === 0 ? ['React', 'Node.js'] : ['Python', 'MongoDB'],
        status: i % 5 === 0 ? 'Closed' : 'Active',
        isArchived: false,
        deletedAt: null,
        createdAt: new Date(now - i * 3600000),
      }))
      await Job.insertMany(jobs)

      const apps = Array.from({ length: 60 }, (_, i) => ({
        id: `app_perf_${i}`,
        jobId: `job_perf_${Math.floor(i / 15)}`,
        studentId: `st_perf_${i % 15}`,
        recruiterId: 'rec_perf_1',
        status: i % 3 === 0 ? APPLICATION_STATUS.SHORTLISTED : APPLICATION_STATUS.SCREENING,
        appliedAt: new Date(now - i * 1800000),
      }))
      await Application.insertMany(apps)

      const notifs = Array.from({ length: 40 }, (_, i) => ({
        id: `notif_perf_${i}`,
        userId: `st_perf_${i % 5}`,
        type: 'status_change',
        title: `Update ${i}`,
        message: 'Status changed',
        read: i % 2 === 0,
        createdAt: new Date(now - i * 60000),
      }))
      await Notification.insertMany(notifs)

      const audits = Array.from({ length: 40 }, (_, i) => ({
        id: `audit_perf_${i}`,
        actorId: 'admin_perf_1',
        actorRole: 'admin',
        action: i % 2 === 0 ? 'JOB_CREATED' : 'USER_LOGIN',
        targetType: 'job',
        targetId: `job_perf_${i % 5}`,
        timestamp: new Date(now - i * 60000),
      }))
      await AuditLog.insertMany(audits)

      const users = Array.from({ length: 30 }, (_, i) => ({
        id: `usr_perf_${i}`,
        fullName: `Perf User ${i}`,
        email: `perf.user.${i}@skillbridge.io`,
        passwordHash: '$2b$10$iN/FUQ5Gkz7TruEdUpOFBe81yHxzLAgDClhhuGQU1od9ldtSyRLce',
        role: i % 3 === 0 ? 'recruiter' : 'student',
        status: i % 4 === 0 ? 'Suspended' : 'Active',
        createdAt: new Date(now - i * 60000),
      }))
      await User.insertMany(users)
    })

    it('uses IXSCAN (zero COLLSCAN) for all 8 core production query patterns', async () => {
      const checks = [
        {
          name: 'Jobs filtered (status, type, arrangement) + sorted (minSalary, createdAt)',
          plan: await Job.find({ status: 'Active', type: 'Full-time', arrangement: 'Remote' })
            .sort({ minSalary: -1, createdAt: -1 })
            .limit(10)
            .explain('executionStats'),
        },
        {
          name: 'Jobs by skills + status',
          plan: await Job.find({ skills: 'React', status: 'Active' }).limit(10).explain('executionStats'),
        },
        {
          name: 'Recruiter jobs sorted by createdAt',
          plan: await Job.find({ recruiterId: 'rec_perf_1' })
            .sort({ createdAt: -1 })
            .limit(10)
            .explain('executionStats'),
        },
        {
          name: 'Applications by student sorted by appliedAt',
          plan: await Application.find({ studentId: 'st_perf_1' })
            .sort({ appliedAt: -1 })
            .limit(10)
            .explain('executionStats'),
        },
        {
          name: 'Applications by job + status sorted by appliedAt',
          plan: await Application.find({ jobId: 'job_perf_0', status: APPLICATION_STATUS.SHORTLISTED })
            .sort({ appliedAt: -1 })
            .limit(10)
            .explain('executionStats'),
        },
        {
          name: 'Notifications by user sorted by createdAt',
          plan: await Notification.find({ userId: 'st_perf_1' })
            .sort({ createdAt: -1 })
            .limit(20)
            .explain('executionStats'),
        },
        {
          name: 'AuditLogs by resource (targetType + targetId) sorted by timestamp',
          plan: await AuditLog.find({ targetType: 'job', targetId: 'job_perf_0' })
            .sort({ timestamp: -1 })
            .limit(25)
            .explain('executionStats'),
        },
        {
          name: 'Users by role + status sorted by createdAt',
          plan: await User.find({ role: 'student', status: 'Active' })
            .sort({ createdAt: -1 })
            .limit(10)
            .explain('executionStats'),
        },
      ]

      for (const check of checks) {
        const winningPlan = check.plan.queryPlanner?.winningPlan
        const stats = check.plan.executionStats
        const usedIxscan = hasStage(winningPlan, 'IXSCAN')
        const usedCollscan = hasStage(winningPlan, 'COLLSCAN')
        const indexName = extractIndexName(winningPlan)

        console.log(
          `[EXPLAIN] ${check.name} -> index=${indexName}, nReturned=${stats.nReturned}, keysExamined=${stats.totalKeysExamined}, docsExamined=${stats.totalDocsExamined}, timeMs=${stats.executionTimeMillis}`
        )

        expect(usedIxscan, `Expected IXSCAN for: ${check.name}`).toBe(true)
        expect(usedCollscan, `Unexpected COLLSCAN for: ${check.name}`).toBe(false)
      }
    })
  })
})
