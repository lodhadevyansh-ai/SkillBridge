import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { AuditLog } from '../src/models/index.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createAdminUser, createRecruiterJob } from './helpers.js'

describe('Backend Admin Governance & Moderation Suite (MongoMemoryReplSet)', () => {
  beforeAll(async () => {
    await connectTestDatabase('admin_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('supports admin dashboard, analytics, user moderation, job moderation, settings, and audit logs', async () => {
    const admin = await createAdminUser()
    const student = await registerStudent({ fullName: 'Moderated Student' })
    const recruiter = await registerRecruiter({ companyName: 'Moderation Corp' })
    const { res: jobCreateRes, job } = await createRecruiterJob(recruiter.token, {
      title: 'Under Review Role',
      status: 'Draft',
    })
    expect(jobCreateRes.status).toBe(201)

    // Dashboard & Analytics
    const dashRes = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${admin.token}`)
    expect(dashRes.status).toBe(200)

    const analyticsRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${admin.token}`)
    expect(analyticsRes.status).toBe(200)

    // List users (never exposes passwordHash)
    const usersRes = await request(app)
      .get('/api/admin/users?page=1&limit=10')
      .set('Authorization', `Bearer ${admin.token}`)
    expect(usersRes.status).toBe(200)
    const usersList = Array.isArray(usersRes.body.data)
      ? usersRes.body.data
      : usersRes.body.data?.users || usersRes.body.users || []
    expect(usersList.length).toBeGreaterThanOrEqual(3)
    expect(usersList.every((u) => u.passwordHash === undefined)).toBe(true)

    // Suspend user -> blocks login -> reactivate user
    const suspendRes = await request(app)
      .patch(`/api/admin/users/${student.user.id}/suspend`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Spam behavior detected' })
    expect(suspendRes.status).toBe(200)

    const blockedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: student.password })
    expect(blockedLogin.status).toBe(403)

    const activateRes = await request(app)
      .patch(`/api/admin/users/${student.user.id}/activate`)
      .set('Authorization', `Bearer ${admin.token}`)
    expect(activateRes.status).toBe(200)

    // Job moderation: list, approve, remove
    const jobsRes = await request(app)
      .get('/api/admin/jobs?status=all&page=1&limit=10')
      .set('Authorization', `Bearer ${admin.token}`)
    expect(jobsRes.status).toBe(200)
    const adminJobsList = Array.isArray(jobsRes.body.data)
      ? jobsRes.body.data
      : jobsRes.body.data?.jobs || jobsRes.body.jobs || []
    expect(adminJobsList.length).toBeGreaterThanOrEqual(1)

    const approveRes = await request(app)
      .patch(`/api/admin/jobs/${job.id}/approve`)
      .set('Authorization', `Bearer ${admin.token}`)
    expect(approveRes.status).toBe(200)

    const removeRes = await request(app)
      .delete(`/api/admin/jobs/${job.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Policy violation' })
    expect(removeRes.status).toBe(200)

    // Admin settings get & update
    const getSettings = await request(app)
      .get('/api/admin/settings')
      .set('Authorization', `Bearer ${admin.token}`)
    expect(getSettings.status).toBe(200)

    const putSettings = await request(app)
      .put('/api/admin/settings')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ maintenanceMode: false, requireJobApproval: true })
    expect(putSettings.status).toBe(200)

    // Audit logs persisted in MongoDB and retrievable via API
    const logsRes = await request(app)
      .get('/api/admin/audit-logs?page=1&limit=10')
      .set('Authorization', `Bearer ${admin.token}`)
    expect(logsRes.status).toBe(200)
    const dbAuditCount = await AuditLog.countDocuments({})
    expect(dbAuditCount).toBeGreaterThanOrEqual(2)
  })
})
