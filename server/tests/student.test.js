import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

describe('Backend Student & Jobs Integration Suite (MongoMemoryReplSet)', () => {
  beforeAll(async () => {
    await connectTestDatabase('student_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('supports student profile persistence, dashboard, stats, and analytics', async () => {
    const student = await registerStudent({ fullName: 'Priya Sharma' })

    const updateRes = await request(app)
      .put('/api/student/profile')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        headline: 'Full-Stack React & Node.js Developer',
        location: 'Bengaluru, India',
        skills: ['React', 'Node.js', 'MongoDB', 'TypeScript'],
        about: 'Building reliable web applications with automated testing.',
      })
    expect(updateRes.status).toBe(200)

    const profileRes = await request(app)
      .get('/api/student/profile')
      .set('Authorization', `Bearer ${student.token}`)
    expect(profileRes.status).toBe(200)
    const profile = profileRes.body.data || profileRes.body.profile
    expect(profile.headline).toBe('Full-Stack React & Node.js Developer')
    expect(profile.skills).toContain('MongoDB')

    const dashRes = await request(app)
      .get('/api/student/dashboard')
      .set('Authorization', `Bearer ${student.token}`)
    expect(dashRes.status).toBe(200)
    expect(dashRes.body.success).toBe(true)

    const statsRes = await request(app)
      .get('/api/student/dashboard/stats')
      .set('Authorization', `Bearer ${student.token}`)
    expect(statsRes.status).toBe(200)

    const analyticsRes = await request(app)
      .get('/api/student/analytics')
      .set('Authorization', `Bearer ${student.token}`)
    expect(analyticsRes.status).toBe(200)
  })

  it('supports job search, filtering, pagination, skill-match, bookmarking, and application lifecycle', async () => {
    const recruiter = await registerRecruiter({ companyName: 'Razorpay Tech' })
    const { job } = await createRecruiterJob(recruiter.token, {
      title: 'Frontend React Engineer',
      type: 'Full-time',
      arrangement: 'Remote',
      location: 'Bengaluru',
      minSalary: 1500000,
      skills: ['React', 'TypeScript', 'Tailwind CSS'],
    })

    const student = await registerStudent()
    await request(app)
      .put('/api/student/profile')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ skills: ['React', 'TypeScript'] })

    // Public job search & filters
    const listRes = await request(app)
      .get('/api/jobs?search=Frontend&arrangement=Remote&limit=10&page=1')
      .set('Authorization', `Bearer ${student.token}`)
    expect(listRes.status).toBe(200)
    const jobsPayload = listRes.body.data || listRes.body
    const jobsArr = Array.isArray(jobsPayload) ? jobsPayload : jobsPayload.jobs
    expect(jobsArr.length).toBe(1)

    // Job detail + skill match
    const detailRes = await request(app)
      .get(`/api/jobs/${job.id}`)
      .set('Authorization', `Bearer ${student.token}`)
    expect(detailRes.status).toBe(200)
    expect((detailRes.body.data || detailRes.body.job).id).toBe(job.id)

    const matchRes = await request(app)
      .get(`/api/jobs/${job.id}/skill-match`)
      .set('Authorization', `Bearer ${student.token}`)
    expect(matchRes.status).toBe(200)

    // Save & unsave job
    const saveRes = await request(app)
      .post(`/api/jobs/${job.id}/save`)
      .set('Authorization', `Bearer ${student.token}`)
    expect(saveRes.status).toBe(200)

    const savedList = await request(app)
      .get('/api/student/saved-jobs')
      .set('Authorization', `Bearer ${student.token}`)
    expect(savedList.status).toBe(200)
    const savedJobsArr = Array.isArray(savedList.body.data)
      ? savedList.body.data
      : savedList.body.data?.savedJobs || savedList.body.data?.jobs || savedList.body.savedJobs || []
    expect(savedJobsArr.some((j) => j.id === job.id)).toBe(true)

    const removeSaved = await request(app)
      .delete(`/api/student/saved-jobs/${job.id}`)
      .set('Authorization', `Bearer ${student.token}`)
    expect(removeSaved.status).toBe(200)

    // Apply to job
    const applyRes = await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ resumeName: 'Priya_Resume.pdf', coverLetter: 'Excited to contribute!' })
    expect(applyRes.status).toBe(201)
    const appId = (applyRes.body.data || applyRes.body.application).id

    // Application status & list & detail
    const statusRes = await request(app)
      .get(`/api/jobs/${job.id}/application-status`)
      .set('Authorization', `Bearer ${student.token}`)
    expect(statusRes.status).toBe(200)
    expect((statusRes.body.data || statusRes.body).hasApplied).toBe(true)

    const appsRes = await request(app)
      .get('/api/applications')
      .set('Authorization', `Bearer ${student.token}`)
    expect(appsRes.status).toBe(200)
    const appsList = appsRes.body.data?.applications || appsRes.body.applications || []
    expect(appsList.length).toBe(1)

    const appDetail = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${student.token}`)
    expect(appDetail.status).toBe(200)

    // Notifications created on apply -> list and mark read
    const notifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${student.token}`)
    expect(notifRes.status).toBe(200)
    const notifs = notifRes.body.data || notifRes.body.notifications || []
    expect(notifs.length).toBeGreaterThanOrEqual(1)

    const markAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${student.token}`)
    expect(markAll.status).toBe(200)

    // Withdraw application
    const withdrawRes = await request(app)
      .post(`/api/applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ reason: 'Accepted another opportunity' })
    expect(withdrawRes.status).toBe(200)

    // Repeated withdrawal rejected
    const repeatWithdraw = await request(app)
      .post(`/api/applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({})
    expect(repeatWithdraw.status).toBe(400)
  })
})
