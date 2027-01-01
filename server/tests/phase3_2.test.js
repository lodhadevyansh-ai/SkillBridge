import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { Application, HiringPipeline, Job } from '../src/models/index.js'
import {
  createDefaultPipelineStages,
  validatePipelineStages,
} from '../src/models/HiringPipeline.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

function buildDesignPipelineInput(name = 'Design Intern Pipeline') {
  return {
    name,
    isDefault: false,
    stages: [
      {
        tempId: 't_applied',
        name: 'Applied',
        canonicalCategory: 'applied',
        order: 0,
        color: '#64748B',
        isTerminal: false,
        allowedNextStageIds: ['t_portfolio', 't_rejected'],
        autoNotifyCandidate: false,
      },
      {
        tempId: 't_portfolio',
        name: 'Portfolio Review',
        canonicalCategory: 'screening',
        order: 1,
        color: '#3B82F6',
        isTerminal: false,
        allowedNextStageIds: ['t_interview', 't_rejected'],
        autoNotifyCandidate: true,
      },
      {
        tempId: 't_interview',
        name: 'Design Interview',
        canonicalCategory: 'interview',
        order: 2,
        color: '#6366F1',
        isTerminal: false,
        allowedNextStageIds: ['t_offer', 't_rejected'],
        autoNotifyCandidate: true,
      },
      {
        tempId: 't_offer',
        name: 'Offer',
        canonicalCategory: 'offer',
        order: 3,
        color: '#10B981',
        isTerminal: false,
        allowedNextStageIds: ['t_hired', 't_rejected'],
        autoNotifyCandidate: true,
      },
      {
        tempId: 't_hired',
        name: 'Hired',
        canonicalCategory: 'hired',
        order: 4,
        color: '#059669',
        isTerminal: true,
        allowedNextStageIds: [],
        autoNotifyCandidate: true,
      },
      {
        tempId: 't_rejected',
        name: 'Rejected',
        canonicalCategory: 'rejected',
        order: 5,
        color: '#EF4444',
        isTerminal: true,
        allowedNextStageIds: [],
        autoNotifyCandidate: true,
      },
    ],
  }
}

describe('Phase 3.2 — Configurable Hiring Stages Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase32_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. HiringPipeline Validation Unit Tests
  // --------------------------------------------------------------------------
  describe('HiringPipeline Stage Validation Unit Tests', () => {
    it('accepts valid default 8-stage pipeline and rejects malformed configurations', () => {
      const valid = validatePipelineStages(createDefaultPipelineStages())
      expect(valid.valid).toBe(true)
      expect(valid.errors).toEqual([])

      // Empty / too few stages
      expect(validatePipelineStages([]).valid).toBe(false)

      // Duplicate stageIds
      const dupIds = createDefaultPipelineStages()
      dupIds[1].stageId = dupIds[0].stageId
      expect(validatePipelineStages(dupIds).valid).toBe(false)

      // Invalid canonicalCategory
      const badCat = createDefaultPipelineStages()
      badCat[1].canonicalCategory = 'made_up_category'
      expect(validatePipelineStages(badCat).valid).toBe(false)

      // Duplicate order values
      const dupOrder = createDefaultPipelineStages()
      dupOrder[1].order = 0
      expect(validatePipelineStages(dupOrder).valid).toBe(false)

      // Dangling allowedNextStageIds reference
      const dangling = createDefaultPipelineStages()
      dangling[0].allowedNextStageIds.push('stg_nonexistent')
      expect(validatePipelineStages(dangling).valid).toBe(false)

      // Self-referencing transition
      const selfRef = createDefaultPipelineStages()
      selfRef[0].allowedNextStageIds.push(selfRef[0].stageId)
      expect(validatePipelineStages(selfRef).valid).toBe(false)

      // Terminal stage with outgoing transitions
      const badTerminal = createDefaultPipelineStages()
      badTerminal[6].allowedNextStageIds = ['applied']
      expect(validatePipelineStages(badTerminal).valid).toBe(false)
    })
  })

  // --------------------------------------------------------------------------
  // B. Pipeline Controller & Ownership Isolation Tests
  // --------------------------------------------------------------------------
  describe('Pipeline CRUD, Ownership & Legacy Job Initialization', () => {
    it('creates, lists, and updates recruiter-owned templates while blocking cross-recruiter access and template hijacking', async () => {
      const recA = await registerRecruiter({ companyName: 'DesignCo' })
      const recB = await registerRecruiter({ companyName: 'OtherCo' })

      // Recruiter A creates a custom template
      const createRes = await request(app)
        .post('/api/recruiter/pipelines')
        .set('Authorization', `Bearer ${recA.token}`)
        .send(buildDesignPipelineInput())

      expect(createRes.status).toBe(201)
      const tplA = createRes.body.data
      expect(tplA.id).toBeTruthy()
      expect(tplA.jobId).toBeNull()
      expect(tplA.stages).toHaveLength(6)
      // Server generated stable stageIds (not tempIds)
      expect(tplA.stages[1].stageId).toMatch(/^stg_/)
      expect(tplA.stages[0].allowedNextStageIds).toContain(tplA.stages[1].stageId)

      // Recruiter A lists only their own templates
      const listA = await request(app)
        .get('/api/recruiter/pipelines')
        .set('Authorization', `Bearer ${recA.token}`)
      expect(listA.status).toBe(200)
      expect(listA.body.data).toHaveLength(1)

      // Recruiter B sees 0 templates (no cross-recruiter leakage)
      const listB = await request(app)
        .get('/api/recruiter/pipelines')
        .set('Authorization', `Bearer ${recB.token}`)
      expect(listB.status).toBe(200)
      expect(listB.body.data).toHaveLength(0)

      // Recruiter B cannot modify Recruiter A's template (403)
      const hijackUpdate = await request(app)
        .put(`/api/recruiter/pipelines/${tplA.id}`)
        .set('Authorization', `Bearer ${recB.token}`)
        .send({ name: 'Hijacked Pipeline' })
      expect(hijackUpdate.status).toBe(403)

      // Recruiter B cannot assign Recruiter A's template to Recruiter B's job (403)
      const { job: jobB } = await createRecruiterJob(recB.token, { title: 'RecB Role' })
      const hijackAssign = await request(app)
        .put(`/api/recruiter/jobs/${jobB.id}/pipeline`)
        .set('Authorization', `Bearer ${recB.token}`)
        .send({ templateId: tplA.id })
      expect(hijackAssign.status).toBe(403)

      // Recruiter B cannot read Recruiter A's job pipeline (403)
      const { job: jobA } = await createRecruiterJob(recA.token, {
        title: 'Design Intern',
        pipelineTemplateId: tplA.id,
      })
      const unauthGetJobPipe = await request(app)
        .get(`/api/recruiter/jobs/${jobA.id}/pipeline`)
        .set('Authorization', `Bearer ${recB.token}`)
      expect(unauthGetJobPipe.status).toBe(403)

      // Legacy job without pipelineId initializes idempotently without creating duplicates
      await Job.updateOne({ id: jobB.id }, { $set: { pipelineId: null } })
      await HiringPipeline.deleteMany({ jobId: jobB.id })

      const firstInit = await request(app)
        .get(`/api/recruiter/jobs/${jobB.id}/pipeline`)
        .set('Authorization', `Bearer ${recB.token}`)
      expect(firstInit.status).toBe(200)

      const secondInit = await request(app)
        .get(`/api/recruiter/jobs/${jobB.id}/pipeline`)
        .set('Authorization', `Bearer ${recB.token}`)
      expect(secondInit.status).toBe(200)
      expect(secondInit.body.data.id).toBe(firstInit.body.data.id)
      expect(await HiringPipeline.countDocuments({ jobId: jobB.id })).toBe(1)
    })
  })

  // --------------------------------------------------------------------------
  // C. Active-Candidate Protection & Safe Rename/Reorder Tests
  // --------------------------------------------------------------------------
  describe('Active-Candidate Protection on Stage Deletion, Rename & Reorder', () => {
    it('blocks deleting an occupied stage with HTTP 409 STAGE_HAS_ACTIVE_CANDIDATES, allows deleting unused stages, and preserves references on rename/reorder', async () => {
      const rec = await registerRecruiter()
      const tplRes = await request(app)
        .post('/api/recruiter/pipelines')
        .set('Authorization', `Bearer ${rec.token}`)
        .send(buildDesignPipelineInput())
      const tpl = tplRes.body.data

      const { job } = await createRecruiterJob(rec.token, {
        title: 'UI Design Intern',
        pipelineTemplateId: tpl.id,
      })

      const jobPipeRes = await request(app)
        .get(`/api/recruiter/jobs/${job.id}/pipeline`)
        .set('Authorization', `Bearer ${rec.token}`)
      const jobPipe = jobPipeRes.body.data

      const portfolioStage = jobPipe.stages.find((s) => s.name === 'Portfolio Review')
      const interviewStage = jobPipe.stages.find((s) => s.name === 'Design Interview')

      // Student applies and recruiter moves them into Portfolio Review
      const student = await registerStudent()
      const applyRes = await request(app)
        .post(`/api/jobs/${job.id}/apply`)
        .set('Authorization', `Bearer ${student.token}`)
        .send({ resumeName: 'Portfolio.pdf' })
      const appId = applyRes.body.data.id

      const moveRes = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stage: portfolioStage.stageId })
      expect(moveRes.status).toBe(200)

      // 1. Attempt to delete occupied `Portfolio Review` stage WITHOUT migration -> 409 STAGE_HAS_ACTIVE_CANDIDATES
      const stagesWithoutPortfolio = jobPipe.stages
        .filter((s) => s.stageId !== portfolioStage.stageId)
        .map((s, idx) => ({
          ...s,
          order: idx,
          allowedNextStageIds: s.allowedNextStageIds.filter((id) => id !== portfolioStage.stageId),
        }))

      const blockedDelete = await request(app)
        .put(`/api/recruiter/pipelines/${jobPipe.id}`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stages: stagesWithoutPortfolio })

      expect(blockedDelete.status).toBe(409)
      expect(blockedDelete.body.code).toBe('STAGE_HAS_ACTIVE_CANDIDATES')
      // Verify pipeline was NOT partially mutated
      const unchangedPipe = await HiringPipeline.findOne({ id: jobPipe.id }).lean()
      expect(unchangedPipe.stages.some((s) => s.stageId === portfolioStage.stageId)).toBe(true)

      // 2. Rename & reorder occupied stage preserves stageId and application reference
      const renamedStages = jobPipe.stages.map((s) =>
        s.stageId === portfolioStage.stageId ? { ...s, name: 'Case Study & Portfolio Review' } : s
      )
      const renameRes = await request(app)
        .put(`/api/recruiter/pipelines/${jobPipe.id}`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stages: renamedStages })

      expect(renameRes.status).toBe(200)
      expect(
        renameRes.body.data.stages.find((s) => s.stageId === portfolioStage.stageId).name
      ).toBe('Case Study & Portfolio Review')

      // Source template was NOT mutated when editing job-specific pipeline!
      const sourceTpl = await HiringPipeline.findOne({ id: tpl.id }).lean()
      expect(sourceTpl.stages.find((s) => s.stageId === portfolioStage.stageId).name).toBe(
        'Portfolio Review'
      )

      // 3. Delete UNUSED `Design Interview` stage succeeds (200)
      const stagesWithoutUnused = renameRes.body.data.stages
        .filter((s) => s.stageId !== interviewStage.stageId)
        .map((s, idx) => ({
          ...s,
          order: idx,
          allowedNextStageIds: s.allowedNextStageIds.filter((id) => id !== interviewStage.stageId),
        }))

      const deleteUnusedRes = await request(app)
        .put(`/api/recruiter/pipelines/${jobPipe.id}`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stages: stagesWithoutUnused })
      expect(deleteUnusedRes.status).toBe(200)
      expect(deleteUnusedRes.body.data.stages).toHaveLength(5)
    })
  })

  // --------------------------------------------------------------------------
  // D. Dynamic Pipeline State Machine Tests
  // --------------------------------------------------------------------------
  describe('Dynamic Pipeline State Machine Integration', () => {
    it('enforces job-specific custom stage transitions, maps canonicalCategory for analytics, and rejects foreign-pipeline stageIds', async () => {
      const rec = await registerRecruiter()

      // Create two distinct pipelines
      const designTpl = (
        await request(app)
          .post('/api/recruiter/pipelines')
          .set('Authorization', `Bearer ${rec.token}`)
          .send(buildDesignPipelineInput('Design Flow'))
      ).body.data

      const otherTpl = (
        await request(app)
          .post('/api/recruiter/pipelines')
          .set('Authorization', `Bearer ${rec.token}`)
          .send(buildDesignPipelineInput('Separate Backend Flow'))
      ).body.data

      const { job } = await createRecruiterJob(rec.token, {
        title: 'Product Design Intern',
        pipelineTemplateId: designTpl.id,
      })

      const jobPipe = (
        await request(app)
          .get(`/api/recruiter/jobs/${job.id}/pipeline`)
          .set('Authorization', `Bearer ${rec.token}`)
      ).body.data

      const portfolioStage = jobPipe.stages.find((s) => s.name === 'Portfolio Review')
      const interviewStage = jobPipe.stages.find((s) => s.name === 'Design Interview')
      const foreignStageId = otherTpl.stages[1].stageId

      const student = await registerStudent()
      const appId = (
        await request(app)
          .post(`/api/jobs/${job.id}/apply`)
          .set('Authorization', `Bearer ${student.token}`)
          .send({ resumeName: 'DesignCV.pdf' })
      ).body.data.id

      // 1. Disallowed skip: Applied -> Design Interview (not in allowedNextStageIds) -> 400 INVALID_STAGE_TRANSITION
      const badSkip = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stage: interviewStage.stageId })
      expect(badSkip.status).toBe(400)
      expect(badSkip.body.code).toBe('INVALID_STAGE_TRANSITION')

      // 2. Stage belonging to another pipeline -> 400 INVALID_STAGE_TRANSITION
      const foreignStageRes = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stage: foreignStageId })
      expect(foreignStageRes.status).toBe(400)
      expect(foreignStageRes.body.code).toBe('INVALID_STAGE_TRANSITION')

      // 3. Valid custom transition: Applied -> Portfolio Review (canonicalCategory: 'screening')
      const okStep1 = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stage: portfolioStage.stageId })
      expect(okStep1.status).toBe(200)
      expect(okStep1.body.data.currentStageId).toBe(portfolioStage.stageId)
      expect(okStep1.body.data.stage).toBe('screening') // canonical category preserved for analytics!
      expect(okStep1.body.data.stageLabel).toBe('Portfolio Review')

      const updatedJob = await Job.findOne({ id: job.id }).lean()
      expect(updatedJob.stageCounts.screening).toBe(1)
      expect(updatedJob.stageCounts.applied).toBe(0)

      // 4. Valid custom transition: Portfolio Review -> Design Interview (canonicalCategory: 'interview')
      const okStep2 = await request(app)
        .patch(`/api/recruiter/candidates/${appId}/stage`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ stage: interviewStage.stageId })
      expect(okStep2.status).toBe(200)
      expect(okStep2.body.data.currentStageId).toBe(interviewStage.stageId)
      expect(okStep2.body.data.stage).toBe('interview')

      const appDoc = await Application.findOne({ id: appId }).lean()
      expect(appDoc.stageHistory.length).toBe(3) // applied + screening + interview
    })
  })
})
