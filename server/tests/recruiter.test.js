import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

describe('Backend Recruiter & Pipeline Integration Suite (MongoMemoryReplSet)', () => {
  beforeAll(async () => {
    await connectTestDatabase('recruiter_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('manages recruiter profile, dashboard, analytics, and complete job lifecycle', async () => {
    const recruiter = await registerRecruiter({ companyName: 'Stripe India' })

    const updateProfile = await request(app)
      .put('/api/recruiter/profile')
      .set('Authorization', `Bearer ${recruiter.token}`)
      .send({
        companyName: 'Stripe India',
        headquarters: 'Bengaluru',
        industry: 'FinTech',
        website: 'https://stripe.com',
      })
    expect(updateProfile.status).toBe(200)

    const getProfile = await request(app)
      .get('/api/recruiter/profile')
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(getProfile.status).toBe(200)
    expect((getProfile.body.data || getProfile.body.profile).companyName).toBe('Stripe India')

    // Create -> Get -> Update -> Close -> Publish -> Delete (no applicants -> hard delete)
    const { res: createRes, job } = await createRecruiterJob(recruiter.token, {
      title: 'Platform Backend Engineer',
      status: 'Draft',
    })
    expect(createRes.status).toBe(201)

    const publishRes = await request(app)
      .patch(`/api/recruiter/jobs/${job.id}/publish`)
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(publishRes.status).toBe(200)
    expect((publishRes.body.data || publishRes.body.job).status).toBe('Active')

    const updateJob = await request(app)
      .put(`/api/recruiter/jobs/${job.id}`)
      .set('Authorization', `Bearer ${recruiter.token}`)
      .send({ title: 'Senior Platform Backend Engineer' })
    expect(updateJob.status).toBe(200)
    expect((updateJob.body.data || updateJob.body.job).title).toBe('Senior Platform Backend Engineer')

    const closeRes = await request(app)
      .patch(`/api/recruiter/jobs/${job.id}/close`)
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(closeRes.status).toBe(200)
    expect((closeRes.body.data || closeRes.body.job).status).toBe('Closed')

    const jobsList = await request(app)
      .get('/api/recruiter/jobs')
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(jobsList.status).toBe(200)
    const recJobs = jobsList.body.data?.jobs || jobsList.body.jobs || []
    expect(recJobs.length).toBe(1)

    const dashRes = await request(app)
      .get('/api/recruiter/dashboard')
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(dashRes.status).toBe(200)

    const statsRes = await request(app)
      .get('/api/recruiter/dashboard/stats')
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(statsRes.status).toBe(200)

    const analyticsRes = await request(app)
      .get('/api/recruiter/analytics')
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(analyticsRes.status).toBe(200)

    const delRes = await request(app)
      .delete(`/api/recruiter/jobs/${job.id}`)
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(delRes.status).toBe(200)
  })

  it('manages candidate pipeline stages, interviews, and recruiter notes accurately', async () => {
    const recruiter = await registerRecruiter({ companyName: 'Linear' })
    const { job } = await createRecruiterJob(recruiter.token, { title: 'Product Designer' })
    const student = await registerStudent({ fullName: 'Devina Patel' })

    const applyRes = await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ resumeName: 'Devina_Portfolio.pdf' })
    expect(applyRes.status).toBe(201)
    const appId = (applyRes.body.data || applyRes.body.application).id

    // List candidates & candidate detail
    const candList = await request(app)
      .get('/api/recruiter/candidates')
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(candList.status).toBe(200)
    const cands = Array.isArray(candList.body.data)
      ? candList.body.data
      : candList.body.data?.candidates || candList.body.data?.items || candList.body.candidates || []
    expect(cands.length).toBe(1)

    const candDetail = await request(app)
      .get(`/api/recruiter/candidates/${appId}`)
      .set('Authorization', `Bearer ${recruiter.token}`)
    expect(candDetail.status).toBe(200)

    // Update stage -> shortlisted
    const stageRes = await request(app)
      .patch(`/api/recruiter/candidates/${appId}/stage`)
      .set('Authorization', `Bearer ${recruiter.token}`)
      .send({ stage: 'shortlisted', note: 'Strong portfolio' })
    expect(stageRes.status).toBe(200)

    // Schedule interview
    const interviewRes = await request(app)
      .post(`/api/recruiter/candidates/${appId}/interview`)
      .set('Authorization', `Bearer ${recruiter.token}`)
      .send({
        interviewDate: '2026-12-30',
        interviewTime: '15:00',
        interviewMode: 'Video Call',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        instructions: 'Bring two case studies',
      })
    expect(interviewRes.status).toBe(200)

    // Add note
    const noteRes = await request(app)
      .post(`/api/recruiter/candidates/${appId}/notes`)
      .set('Authorization', `Bearer ${recruiter.token}`)
      .send({ text: 'Excellent design systems thinking.' })
    expect([200, 201]).toContain(noteRes.status)
  })
})
