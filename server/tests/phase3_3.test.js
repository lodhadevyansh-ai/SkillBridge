import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { Application, HiringPipeline, Job, StudentProfile } from '../src/models/index.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

function buildCustomBoardPipeline() {
  return {
    name: 'Backend Kanban Flow',
    stages: [
      {
        tempId: 's_app',
        name: 'Applied',
        canonicalCategory: 'applied',
        order: 0,
        color: '#64748B',
        isTerminal: false,
        allowedNextStageIds: ['s_code', 's_rej'],
        autoNotifyCandidate: false,
      },
      {
        tempId: 's_code',
        name: 'Coding Assessment',
        canonicalCategory: 'assessment',
        order: 1,
        color: '#F59E0B',
        isTerminal: false,
        allowedNextStageIds: ['s_sys', 's_rej'],
        autoNotifyCandidate: true,
      },
      {
        tempId: 's_sys',
        name: 'System Design',
        canonicalCategory: 'interview',
        order: 2,
        color: '#6366F1',
        isTerminal: false,
        allowedNextStageIds: ['s_hire', 's_rej'],
        autoNotifyCandidate: true,
      },
      {
        tempId: 's_hire',
        name: 'Hired',
        canonicalCategory: 'hired',
        order: 3,
        color: '#059669',
        isTerminal: true,
        allowedNextStageIds: [],
        autoNotifyCandidate: true,
      },
      {
        tempId: 's_rej',
        name: 'Rejected',
        canonicalCategory: 'rejected',
        order: 4,
        color: '#EF4444',
        isTerminal: true,
        allowedNextStageIds: [],
        autoNotifyCandidate: true,
      },
    ],
  }
}

describe('Phase 3.3 — Kanban Recruitment Board Backend Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase33_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('defines the { jobId: 1, currentStageId: 1, updatedAt: -1 } compound index on Application', () => {
    const indexes = Application.schema.indexes()
    const hasBoardIndex = indexes.some(
      ([fields]) =>
        fields.jobId === 1 && fields.currentStageId === 1 && fields.updatedAt === -1
    )
    expect(hasBoardIndex).toBe(true)
  })

  it('enforces recruiter ownership (401/403/404) and returns dynamic pipeline columns with grouped candidates and accurate counts', async () => {
    const recOwner = await registerRecruiter({ companyName: 'CloudScale' })
    const recOther = await registerRecruiter({ companyName: 'RivalInc' })

    // Create custom pipeline template & assign to job
    const tplRes = await request(app)
      .post('/api/recruiter/pipelines')
      .set('Authorization', `Bearer ${recOwner.token}`)
      .send(buildCustomBoardPipeline())
    expect(tplRes.status).toBe(201)
    const tpl = tplRes.body.data

    const { job } = await createRecruiterJob(recOwner.token, {
      title: 'Senior Backend Engineer',
      pipelineTemplateId: tpl.id,
    })

    // Unauthenticated -> 401
    expect((await request(app).get(`/api/recruiter/jobs/${job.id}/board`)).status).toBe(401)

    // Non-owner recruiter -> 403
    expect(
      (
        await request(app)
          .get(`/api/recruiter/jobs/${job.id}/board`)
          .set('Authorization', `Bearer ${recOther.token}`)
      ).status
    ).toBe(403)

    // Missing job -> 404
    expect(
      (
        await request(app)
          .get('/api/recruiter/jobs/job-does-not-exist/board')
          .set('Authorization', `Bearer ${recOwner.token}`)
      ).status
    ).toBe(404)

    // Empty board returns all 5 custom columns with count=0
    const emptyBoardRes = await request(app)
      .get(`/api/recruiter/jobs/${job.id}/board`)
      .set('Authorization', `Bearer ${recOwner.token}`)
    expect(emptyBoardRes.status).toBe(200)
    expect(emptyBoardRes.body.data.totalCandidates).toBe(0)
    expect(emptyBoardRes.body.data.columns.map((c) => c.name)).toEqual([
      'Applied',
      'Coding Assessment',
      'System Design',
      'Hired',
      'Rejected',
    ])
    expect(emptyBoardRes.body.data.columns.every((c) => c.count === 0 && c.candidates.length === 0)).toBe(true)

    // Register 2 students with profiles, apply, and move Student 2 into Coding Assessment
    const s1 = await registerStudent({ fullName: 'Neha Rao' })
    const s2 = await registerStudent({ fullName: 'Rohan Iyer' })
    await StudentProfile.findOneAndUpdate(
      { userId: s1.user.id },
      { $set: { userId: s1.user.id, fullName: 'Neha Rao', college: 'IIT Bombay', skills: ['Node.js', 'MongoDB', 'Redis'] } },
      { upsert: true }
    )
    await StudentProfile.findOneAndUpdate(
      { userId: s2.user.id },
      { $set: { userId: s2.user.id, fullName: 'Rohan Iyer', college: 'NIT Surathkal', skills: ['Go', 'PostgreSQL', 'Docker'] } },
      { upsert: true }
    )

    const app1 = (
      await request(app)
        .post(`/api/jobs/${job.id}/apply`)
        .set('Authorization', `Bearer ${s1.token}`)
        .send({ resumeName: 'Neha.pdf' })
    ).body.data.id

    const app2 = (
      await request(app)
        .post(`/api/jobs/${job.id}/apply`)
        .set('Authorization', `Bearer ${s2.token}`)
        .send({ resumeName: 'Rohan.pdf' })
    ).body.data.id

    const codingStageId = emptyBoardRes.body.data.columns[1].stageId
    const moveRes = await request(app)
      .patch(`/api/recruiter/candidates/${app2}/stage`)
      .set('Authorization', `Bearer ${recOwner.token}`)
      .send({ stage: codingStageId })
    expect(moveRes.status).toBe(200)

    // Fetch populated board
    const boardRes = await request(app)
      .get(`/api/recruiter/jobs/${job.id}/board`)
      .set('Authorization', `Bearer ${recOwner.token}`)
    expect(boardRes.status).toBe(200)

    const board = boardRes.body.data
    expect(board.totalCandidates).toBe(2)
    expect(board.columns[0].count).toBe(1) // Applied: Neha
    expect(board.columns[0].candidates[0].applicationId).toBe(app1)
    expect(board.columns[0].candidates[0].topSkills).toEqual(['Node.js', 'MongoDB', 'Redis'])
    expect(board.columns[0].candidates[0]).not.toHaveProperty('notes')
    expect(board.columns[0].candidates[0]).not.toHaveProperty('passwordHash')

    expect(board.columns[1].count).toBe(1) // Coding Assessment: Rohan
    expect(board.columns[1].candidates[0].applicationId).toBe(app2)
    expect(board.columns[1].candidates[0].stageName).toBe('Coding Assessment')
    expect(board.columns[1].candidates[0].canonicalCategory).toBe('assessment')
  })

  it('idempotently resolves default pipeline for legacy jobs without pipelineId during board reads', async () => {
    const rec = await registerRecruiter()
    const { job } = await createRecruiterJob(rec.token, { title: 'Legacy Role' })

    // Simulate legacy job without pipelineId
    await Job.updateOne({ id: job.id }, { $set: { pipelineId: null } })
    await HiringPipeline.deleteMany({ jobId: job.id })

    const first = await request(app)
      .get(`/api/recruiter/jobs/${job.id}/board`)
      .set('Authorization', `Bearer ${rec.token}`)
    expect(first.status).toBe(200)
    expect(first.body.data.columns).toHaveLength(8)

    const second = await request(app)
      .get(`/api/recruiter/jobs/${job.id}/board`)
      .set('Authorization', `Bearer ${rec.token}`)
    expect(second.status).toBe(200)
    expect(second.body.data.pipeline.id).toBe(first.body.data.pipeline.id)
    expect(await HiringPipeline.countDocuments({ jobId: job.id })).toBe(1)
  })
})
