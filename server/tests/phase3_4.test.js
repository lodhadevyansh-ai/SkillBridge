import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import {
  Application,
  AssessmentSubmission,
  Notification,
} from '../src/models/index.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

describe('Phase 3.4 — Assessment Management End-to-End Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase34_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('validates Assessment creation, enforces job ownership, and rejects invalid type, scores, and URLs', async () => {
    const recA = await registerRecruiter({ companyName: 'AcmeTech' })
    const recB = await registerRecruiter({ companyName: 'OtherTech' })
    const { job } = await createRecruiterJob(recA.token, { title: 'Frontend Engineer' })

    // Invalid type -> 400
    const badType = await request(app)
      .post('/api/assessments')
      .set('Authorization', `Bearer ${recA.token}`)
      .send({
        jobId: job.id,
        title: 'Bad Type Test',
        type: 'essay',
        instructions: 'Write a detailed essay on React rendering.',
        maxScore: 100,
        passingScore: 60,
      })
    expect(badType.status).toBe(400)

    // passingScore > maxScore -> 400
    const badScore = await request(app)
      .post('/api/assessments')
      .set('Authorization', `Bearer ${recA.token}`)
      .send({
        jobId: job.id,
        title: 'Invalid Passing Score',
        type: 'coding',
        instructions: 'Build a responsive data table component.',
        maxScore: 50,
        passingScore: 75,
      })
    expect(badScore.status).toBe(400)

    // Invalid executable URL -> 400
    const badUrl = await request(app)
      .post('/api/assessments')
      .set('Authorization', `Bearer ${recA.token}`)
      .send({
        jobId: job.id,
        title: 'Executable Link',
        type: 'coding',
        instructions: 'Build a responsive data table component.',
        resourceLinks: ['https://evil.example.com/setup.exe'],
        maxScore: 100,
        passingScore: 60,
      })
    expect(badUrl.status).toBe(400)

    // Unauthorized recruiter -> 403
    const hijack = await request(app)
      .post('/api/assessments')
      .set('Authorization', `Bearer ${recB.token}`)
      .send({
        jobId: job.id,
        title: 'Unauthorized Assessment',
        type: 'coding',
        instructions: 'Build a responsive data table component.',
        maxScore: 100,
        passingScore: 60,
      })
    expect(hijack.status).toBe(403)

    // Valid creation -> 201
    const ok = await request(app)
      .post('/api/assessments')
      .set('Authorization', `Bearer ${recA.token}`)
      .send({
        jobId: job.id,
        title: 'React State Challenge',
        type: 'coding',
        instructions: 'Implement a filterable Kanban board with unit tests.',
        resourceLinks: ['https://github.com/skillbridge/starter-repo'],
        maxScore: 100,
        passingScore: 70,
        defaultDeadlineDays: 5,
        autoAdvanceOnPass: true,
      })
    expect(ok.status).toBe(201)
    expect(ok.body.data.id).toMatch(/^asmt_/)
    expect(ok.body.data.autoAdvanceOnPass).toBe(true)
  })

  it('executes full lifecycle: assign (advances to assessment stage + prevents duplicates), student fetch & submit, grade (server-derived pass + auto-advance to interview)', async () => {
    const rec = await registerRecruiter({ companyName: 'Linear' })
    const recOther = await registerRecruiter({ companyName: 'Rival' })
    const { job } = await createRecruiterJob(rec.token, { title: 'Full Stack Dev' })
    const { job: otherJob } = await createRecruiterJob(recOther.token, { title: 'Other Job' })

    const s1 = await registerStudent({ fullName: 'Aarav Patel' })
    const s2 = await registerStudent({ fullName: 'Diya Sen' })

    // s1 applies to Linear job, s2 applies to Rival job
    const app1 = (
      await request(app)
        .post(`/api/jobs/${job.id}/apply`)
        .set('Authorization', `Bearer ${s1.token}`)
        .send({ resumeName: 'Aarav.pdf' })
    ).body.data.id

    const appOther = (
      await request(app)
        .post(`/api/jobs/${otherJob.id}/apply`)
        .set('Authorization', `Bearer ${s2.token}`)
        .send({ resumeName: 'Diya.pdf' })
    ).body.data.id

    // Move s1 to shortlisted so pipeline allows shortlisted -> assessment
    await request(app)
      .patch(`/api/recruiter/candidates/${app1}/stage`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ stage: 'shortlisted' })

    // Create assessment with autoAdvanceOnPass = true
    const asmt = (
      await request(app)
        .post('/api/assessments')
        .set('Authorization', `Bearer ${rec.token}`)
        .send({
          jobId: job.id,
          title: 'API Design & Coding Task',
          type: 'coding',
          instructions: 'Design and implement a REST endpoint with pagination and tests.',
          maxScore: 100,
          passingScore: 70,
          defaultDeadlineDays: 5,
          autoAdvanceOnPass: true,
        })
    ).body.data

    // Assigning to candidate from another job -> 403
    const crossJob = await request(app)
      .post(`/api/assessments/${asmt.id}/assign`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ applicationIds: [appOther] })
    expect(crossJob.status).toBe(403)

    // Assign to s1 -> 201, advances application to `assessment`, creates notification
    const assignRes = await request(app)
      .post(`/api/assessments/${asmt.id}/assign`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ applicationIds: [app1], deadlineDays: 4 })
    expect(assignRes.status).toBe(201)
    expect(assignRes.body.data.assignedCount).toBe(1)
    const subId = assignRes.body.data.submissions[0].id

    expect((await Application.findOne({ id: app1 }).lean()).status).toBe('assessment')
    expect(
      await Notification.countDocuments({ userId: s1.user.id, type: 'assessment_assigned' })
    ).toBe(1)

    // Duplicate assignment rejected -> 409 DUPLICATE_ASSESSMENT_ASSIGNMENT
    const dupAssign = await request(app)
      .post(`/api/assessments/${asmt.id}/assign`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ applicationIds: [app1] })
    expect(dupAssign.status).toBe(409)
    expect(dupAssign.body.code).toBe('DUPLICATE_ASSESSMENT_ASSIGNMENT')

    // Student 1 sees their pending assessment; Student 2 sees 0
    const stu1List = await request(app)
      .get('/api/assessments/student?status=pending')
      .set('Authorization', `Bearer ${s1.token}`)
    expect(stu1List.status).toBe(200)
    expect(stu1List.body.data).toHaveLength(1)
    expect(stu1List.body.data[0].title).toBe('API Design & Coding Task')

    const stu2List = await request(app)
      .get('/api/assessments/student')
      .set('Authorization', `Bearer ${s2.token}`)
    expect(stu2List.status).toBe(200)
    expect(stu2List.body.data).toHaveLength(0)

    // Student 2 cannot submit Student 1's assessment -> 403
    const hijackSubmit = await request(app)
      .post(`/api/assessments/submissions/${subId}/submit`)
      .set('Authorization', `Bearer ${s2.token}`)
      .send({ submissionUrl: 'https://github.com/attacker/repo' })
    expect(hijackSubmit.status).toBe(403)

    // Student 1 submits before deadline -> 200
    const submitRes = await request(app)
      .post(`/api/assessments/submissions/${subId}/submit`)
      .set('Authorization', `Bearer ${s1.token}`)
      .send({
        submissionUrl: 'https://github.com/aarav/skillbridge-task',
        submissionNotes: 'Includes full Vitest coverage.',
      })
    expect(submitRes.status).toBe(200)
    expect(submitRes.body.data.status).toBe('submitted')
    expect(submitRes.body.data.submittedAt).toBeTruthy()

    // Duplicate submission rejected -> 409
    const dupSubmit = await request(app)
      .post(`/api/assessments/submissions/${subId}/submit`)
      .set('Authorization', `Bearer ${s1.token}`)
      .send({ submissionUrl: 'https://github.com/aarav/skillbridge-task-v2' })
    expect(dupSubmit.status).toBe(409)

    // Unauthorized recruiter cannot grade -> 403
    const unauthGrade = await request(app)
      .patch(`/api/assessments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${recOther.token}`)
      .send({ score: 85 })
    expect(unauthGrade.status).toBe(403)

    // Score > maxScore -> 400
    const overScore = await request(app)
      .patch(`/api/assessments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ score: 150 })
    expect(overScore.status).toBe(400)

    // Grade passing score (88 >= 70) even if client falsely sends passed: false -> server derives passed: true & auto-advances to interview!
    const gradeRes = await request(app)
      .patch(`/api/assessments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({
        score: 88,
        passed: false, // must be ignored by server!
        rubricBreakdown: [
          { criterion: 'Code Quality', score: 5, maxScore: 5, comment: 'Clean architecture' },
        ],
        feedback: 'Great work!',
      })
    expect(gradeRes.status).toBe(200)
    expect(gradeRes.body.data.passed).toBe(true)
    expect(gradeRes.body.autoAdvanceResult.advanced).toBe(true)
    expect((await Application.findOne({ id: app1 }).lean()).status).toBe('interview')
    expect(
      await Notification.countDocuments({ userId: s1.user.id, type: 'assessment_graded' })
    ).toBe(1)

    // Duplicate grading rejected -> 409
    const dupGrade = await request(app)
      .patch(`/api/assessments/submissions/${subId}/grade`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ score: 95 })
    expect(dupGrade.status).toBe(409)
  })

  it('rejects submissions past dueAt (marking expired) and does NOT auto-advance when score < passingScore or autoAdvanceOnPass is false', async () => {
    const rec = await registerRecruiter()
    const { job } = await createRecruiterJob(rec.token, { title: 'QA Engineer' })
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

    await request(app)
      .patch(`/api/recruiter/candidates/${app1}/stage`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ stage: 'shortlisted' })
    await request(app)
      .patch(`/api/recruiter/candidates/${app2}/stage`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ stage: 'shortlisted' })

    const asmt = (
      await request(app)
        .post('/api/assessments')
        .set('Authorization', `Bearer ${rec.token}`)
        .send({
          jobId: job.id,
          title: 'Playwright E2E Suite',
          type: 'coding',
          instructions: 'Write automated E2E tests covering login and search.',
          maxScore: 100,
          passingScore: 70,
          autoAdvanceOnPass: true,
        })
    ).body.data

    const assigned = (
      await request(app)
        .post(`/api/assessments/${asmt.id}/assign`)
        .set('Authorization', `Bearer ${rec.token}`)
        .send({ applicationIds: [app1, app2] })
    ).body.data

    const sub1 = assigned.submissions.find((s) => s.applicationId === app1)
    const sub2 = assigned.submissions.find((s) => s.applicationId === app2)

    // 1. Force sub1 dueAt into the past -> submission rejected & marked expired
    await AssessmentSubmission.updateOne(
      { id: sub1.id },
      { $set: { dueAt: new Date(Date.now() - 60000) } }
    )

    const lateSubmit = await request(app)
      .post(`/api/assessments/submissions/${sub1.id}/submit`)
      .set('Authorization', `Bearer ${s1.token}`)
      .send({ submissionUrl: 'https://github.com/late/repo' })
    expect(lateSubmit.status).toBe(400)
    expect(lateSubmit.body.code).toBe('ASSESSMENT_DEADLINE_EXCEEDED')
    expect((await AssessmentSubmission.findOne({ id: sub1.id }).lean()).status).toBe('expired')

    // 2. s2 submits on time, receives failing score (55 < 70) -> remains in `assessment` stage
    await request(app)
      .post(`/api/assessments/submissions/${sub2.id}/submit`)
      .set('Authorization', `Bearer ${s2.token}`)
      .send({ submissionUrl: 'https://github.com/ontime/repo' })

    const failGrade = await request(app)
      .patch(`/api/assessments/submissions/${sub2.id}/grade`)
      .set('Authorization', `Bearer ${rec.token}`)
      .send({ score: 55, feedback: 'Needs stronger edge-case assertions.' })
    expect(failGrade.status).toBe(200)
    expect(failGrade.body.data.passed).toBe(false)
    expect(failGrade.body.autoAdvanceResult.advanced).toBe(false)
    expect((await Application.findOne({ id: app2 }).lean()).status).toBe('assessment')
  })
})
