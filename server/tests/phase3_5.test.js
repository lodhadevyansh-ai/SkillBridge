import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { Interview, Application, Job } from '../src/models/index.js'
import { generateInterviewIcs, escapeIcsText, foldIcsLine } from '../src/utils/icsGenerator.js'
import { migrateLegacyInterviews } from '../src/db/migrations/002_migrate_legacy_interviews.js'
import { emailService } from '../src/services/emailService.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createRecruiterJob } from './helpers.js'

describe('Phase 3.5 — Advanced Interview Management End-to-End Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase35_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
    emailService.clearCache()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  async function seedRecruiterJobAndApplication() {
    const recruiter = await registerRecruiter({ fullName: 'Lead Recruiter' })
    const otherRecruiter = await registerRecruiter({ fullName: 'Other Recruiter' })
    const student = await registerStudent({ fullName: 'Alice Candidate' })
    const otherStudent = await registerStudent({ fullName: 'Bob Student' })

    const { job } = await createRecruiterJob(recruiter.token, {
      title: 'Senior Backend Engineer',
      skills: ['Node.js', 'MongoDB'],
    })
    const appRes1 = await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ resumeName: 'Alice_Resume.pdf' })
    const application = appRes1.body.data

    const appRes2 = await request(app)
      .post(`/api/jobs/${job.id}/apply`)
      .set('Authorization', `Bearer ${otherStudent.token}`)
      .send({ resumeName: 'Bob_Resume.pdf' })
    const otherApplication = appRes2.body.data

    return { recruiter, otherRecruiter, student, otherStudent, job, application, otherApplication }
  }

  describe('A. Interview Model Validation & Multi-Round Support', () => {
    it('validates required fields, score bounds (1-5), recommendation enum, and supports multiple rounds', async () => {
      const { recruiter, student, job, application } = await seedRecruiterJobAndApplication()

      const round1 = await Interview.create({
        id: 'int_model_r1',
        applicationId: application.id,
        jobId: job.id,
        studentId: student.user.id,
        recruiterId: recruiter.user.id,
        roundNumber: 1,
        roundName: 'Technical Screen',
        scheduledAt: new Date('2027-06-10T10:00:00Z'),
        durationMinutes: 45,
        timezone: 'UTC',
        mode: 'video',
      })
      const round2 = await Interview.create({
        id: 'int_model_r2',
        applicationId: application.id,
        jobId: job.id,
        studentId: student.user.id,
        recruiterId: recruiter.user.id,
        roundNumber: 2,
        roundName: 'System Design',
        scheduledAt: new Date('2027-06-12T10:00:00Z'),
        durationMinutes: 60,
        timezone: 'Asia/Kolkata',
        mode: 'video',
      })

      expect(round1.roundNumber).toBe(1)
      expect(round2.roundNumber).toBe(2)

      // Invalid criterion score (> 5) rejected
      await expect(
        Interview.create({
          id: 'int_bad_score',
          applicationId: application.id,
          jobId: job.id,
          studentId: student.user.id,
          recruiterId: recruiter.user.id,
          roundNumber: 3,
          roundName: 'Bad Score',
          scheduledAt: new Date('2027-06-13T10:00:00Z'),
          durationMinutes: 45,
          feedback: {
            criteriaScores: [{ criterion: 'Technical', score: 6 }],
            overallRating: 4,
            recommendation: 'hire',
            submittedBy: recruiter.user.id,
          },
        })
      ).rejects.toThrow()

      // Invalid recommendation enum rejected
      await expect(
        Interview.create({
          id: 'int_bad_rec',
          applicationId: application.id,
          jobId: job.id,
          studentId: student.user.id,
          recruiterId: recruiter.user.id,
          roundNumber: 4,
          roundName: 'Bad Rec',
          scheduledAt: new Date('2027-06-14T10:00:00Z'),
          durationMinutes: 45,
          feedback: {
            criteriaScores: [{ criterion: 'Technical', score: 4 }],
            overallRating: 4,
            recommendation: 'maybe_later',
            submittedBy: recruiter.user.id,
          },
        })
      ).rejects.toThrow()
    })
  })

  describe('B, C, D, E. Scheduling, Conflict Detection, Rescheduling, Feedback & Security Redaction', () => {
    it('executes full multi-round lifecycle, blocks conflicts/IDOR, preserves reschedule history, and strictly redacts feedback from students', async () => {
      const {
        recruiter,
        otherRecruiter,
        student,
        otherStudent,
        application,
        otherApplication,
      } = await seedRecruiterJobAndApplication()

      // 1. Unauthorized recruiter cannot schedule interview for another recruiter's application
      const unauthSched = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${otherRecruiter.token}`)
        .send({
          applicationId: application.id,
          roundNumber: 1,
          roundName: 'Technical Round',
          scheduledAt: '2027-07-01T10:00:00.000Z',
          durationMinutes: 60,
          timezone: 'UTC',
          mode: 'video',
        })
      expect(unauthSched.status).toBe(403)

      // 2. Schedule Round 1 successfully
      const schedRes1 = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          applicationId: application.id,
          roundNumber: 1,
          roundName: 'Technical Deep Dive',
          scheduledAt: '2027-07-01T10:00:00.000Z',
          durationMinutes: 60,
          timezone: 'Asia/Kolkata',
          mode: 'video',
          meetingLink: 'https://meet.google.com/round-one',
          instructions: 'Be ready for live Node.js coding.',
          interviewers: [
            { name: 'Priya Staff', email: 'priya@acme.io', role: 'Staff Engineer' },
          ],
        })
      expect(schedRes1.status).toBe(201)
      const round1 = schedRes1.body.data
      expect(round1.roundNumber).toBe(1)
      expect(round1.status).toBe('scheduled')

      // Verify email logs recorded .ics attachment
      const emailLogs = emailService.getDeliveryLogs()
      expect(
        emailLogs.some(
          (log) =>
            log.metadata?.interviewId === round1.id &&
            Array.isArray(log.metadata?.attachmentFilenames) &&
            log.metadata.attachmentFilenames[0].endsWith('.ics')
        )
      ).toBe(true)

      // 3. Duplicate active round number rejected (409 DUPLICATE_INTERVIEW_ROUND)
      const dupRound = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          applicationId: application.id,
          roundNumber: 1,
          roundName: 'Duplicate Round 1',
          scheduledAt: '2027-07-05T10:00:00.000Z',
          durationMinutes: 45,
        })
      expect(dupRound.status).toBe(409)
      expect(dupRound.body.code).toBe('DUPLICATE_INTERVIEW_ROUND')

      // 4. Overlapping recruiter interview rejected (409 INTERVIEW_SCHEDULE_CONFLICT)
      const conflictRes = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          applicationId: otherApplication.id,
          roundNumber: 1,
          roundName: 'Conflicting Interview',
          scheduledAt: '2027-07-01T10:30:00.000Z', // overlaps 10:00 - 11:00
          durationMinutes: 45,
        })
      expect(conflictRes.status).toBe(409)
      expect(conflictRes.body.code).toBe('INTERVIEW_SCHEDULE_CONFLICT')

      // 5. Non-overlapping interview allowed (Round 2 on same application)
      const schedRes2 = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          applicationId: application.id,
          roundNumber: 2,
          roundName: 'System Design',
          scheduledAt: '2027-07-01T11:00:00.000Z', // starts right when Round 1 ends -> allowed!
          durationMinutes: 60,
          timezone: 'UTC',
          mode: 'video',
        })
      expect(schedRes2.status).toBe(201)
      const round2 = schedRes2.body.data

      // 6. Cancelled interviews do NOT block scheduling
      await Interview.updateOne({ id: round2.id }, { $set: { status: 'cancelled' } })
      const reuseCancelledSlot = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          applicationId: otherApplication.id,
          roundNumber: 1,
          roundName: 'Slot After Cancel',
          scheduledAt: '2027-07-01T11:15:00.000Z',
          durationMinutes: 45,
        })
      expect(reuseCancelledSlot.status).toBe(201)

      // 7. Rescheduling: conflict detected if moving into another active interview
      const reschedConflict = await request(app)
        .patch(`/api/interviews/${round1.id}/reschedule`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          scheduledAt: '2027-07-01T11:30:00.000Z', // overlaps reuseCancelledSlot (11:15-12:00)
          reason: 'Conflict test',
        })
      expect(reschedConflict.status).toBe(409)
      expect(reschedConflict.body.code).toBe('INTERVIEW_SCHEDULE_CONFLICT')

      // 8. Rescheduling: unauthorized recruiter blocked (403)
      const unauthResched = await request(app)
        .patch(`/api/interviews/${round1.id}/reschedule`)
        .set('Authorization', `Bearer ${otherRecruiter.token}`)
        .send({
          scheduledAt: '2027-07-02T14:00:00.000Z',
          reason: 'Not my interview',
        })
      expect(unauthResched.status).toBe(403)

      // 9. Rescheduling: succeeds and preserves history across multiple reschedules
      const resched1 = await request(app)
        .patch(`/api/interviews/${round1.id}/reschedule`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          scheduledAt: '2027-07-02T14:00:00.000Z',
          durationMinutes: 60,
          timezone: 'UTC',
          reason: 'Interviewer travel delay',
        })
      expect(resched1.status).toBe(200)
      expect(resched1.body.data.status).toBe('rescheduled')
      expect(resched1.body.data.rescheduleHistory).toHaveLength(1)
      expect(resched1.body.data.rescheduleHistory[0].reason).toBe('Interviewer travel delay')

      const resched2 = await request(app)
        .patch(`/api/interviews/${round1.id}/reschedule`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          scheduledAt: '2027-07-03T15:00:00.000Z',
          reason: 'Candidate requested Friday slot',
        })
      expect(resched2.status).toBe(200)
      expect(resched2.body.data.rescheduleHistory).toHaveLength(2)
      expect(resched2.body.data.rescheduleHistory[0].reason).toBe('Interviewer travel delay')
      expect(resched2.body.data.rescheduleHistory[1].reason).toBe('Candidate requested Friday slot')

      // 10. Feedback validation & RBAC: student cannot submit feedback (403)
      const studentFeedback = await request(app)
        .post(`/api/interviews/${round1.id}/feedback`)
        .set('Authorization', `Bearer ${student.token}`)
        .send({
          criteriaScores: [{ criterion: 'Technical', score: 5 }],
          overallRating: 5,
          recommendation: 'strong_hire',
          summary: 'Attempting privilege escalation',
        })
      expect(studentFeedback.status).toBe(403)

      // Invalid score rejected (400)
      const badFeedback = await request(app)
        .post(`/api/interviews/${round1.id}/feedback`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          criteriaScores: [{ criterion: 'Technical', score: 9 }],
          overallRating: 4,
          recommendation: 'hire',
          summary: 'Invalid score value',
        })
      expect(badFeedback.status).toBe(400)

      // Valid feedback submission + controlled update
      const fbRes = await request(app)
        .post(`/api/interviews/${round1.id}/feedback`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          criteriaScores: [
            { criterion: 'Technical', score: 5, comment: 'Strong Node.js architecture' },
            { criterion: 'Problem Solving', score: 4, comment: 'Clear debugging approach' },
            { criterion: 'Communication', score: 5, comment: 'Articulate and concise' },
          ],
          overallRating: 4.5,
          recommendation: 'strong_hire',
          summary: 'Confidential recruiter note: top 5% backend candidate.',
        })
      expect(fbRes.status).toBe(200)
      expect(fbRes.body.data.status).toBe('completed')
      expect(fbRes.body.data.feedback.recommendation).toBe('strong_hire')
      expect(fbRes.body.data.feedback.submittedBy).toBe(recruiter.user.id)

      // Recruiter fetches application interviews -> receives full feedback
      const recFetch = await request(app)
        .get(`/api/interviews/application/${application.id}`)
        .set('Authorization', `Bearer ${recruiter.token}`)
      expect(recFetch.status).toBe(200)
      expect(recFetch.body.data[0].feedback).toBeTruthy()
      expect(recFetch.body.data[0].feedback.recommendation).toBe('strong_hire')

      // CRITICAL SECURITY: Student fetches their own interviews -> ALL internal feedback stripped!
      const stuFetch = await request(app)
        .get(`/api/interviews/application/${application.id}`)
        .set('Authorization', `Bearer ${student.token}`)
      expect(stuFetch.status).toBe(200)
      expect(stuFetch.body.data.length).toBeGreaterThanOrEqual(1)
      for (const item of stuFetch.body.data) {
        expect(item.feedback).toBeUndefined()
        expect(item.criteriaScores).toBeUndefined()
        expect(item.overallRating).toBeUndefined()
        expect(item.recommendation).toBeUndefined()
        expect(JSON.stringify(item)).not.toContain('Confidential recruiter note')
        expect(JSON.stringify(item)).not.toContain('strong_hire')
      }

      // Student upcoming endpoint also strictly redacts feedback
      const stuUpcoming = await request(app)
        .get('/api/interviews/student')
        .set('Authorization', `Bearer ${student.token}`)
      expect(stuUpcoming.status).toBe(200)
      expect(JSON.stringify(stuUpcoming.body.data)).not.toContain('Confidential recruiter note')

      // Cross-student IDOR blocked (403)
      const crossStu = await request(app)
        .get(`/api/interviews/application/${application.id}`)
        .set('Authorization', `Bearer ${otherStudent.token}`)
      expect(crossStu.status).toBe(403)

      // Backward compatibility: legacy POST /api/recruiter/candidates/:id/interview delegates to Interview model
      const legacyRes = await request(app)
        .post(`/api/recruiter/candidates/${application.id}/interview`)
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          interviewDate: '2027-07-10',
          interviewTime: '16:00',
          interviewMode: 'Video Call',
          meetingUrl: 'https://meet.google.com/legacy-round',
          instructions: 'Final leadership chat',
        })
      expect(legacyRes.status).toBe(200)
      expect(legacyRes.body.success).toBe(true)
      expect(legacyRes.body.interviewRound.roundNumber).toBe(2) // Round 2 was cancelled so next is 2, or sequential
    })
  })

  describe('F. RFC 5545 Calendar Generator & ICS Download Endpoint', () => {
    it('generates valid RFC 5545 output with UTC DTSTART/DTEND, escaping, folding, and enforces ownership', async () => {
      const { recruiter, student, otherStudent, application } =
        await seedRecruiterJobAndApplication()

      // Unit test ICS generator directly
      const rawIcs = generateInterviewIcs(
        {
          id: 'int_ics_unit_1',
          roundNumber: 1,
          roundName: 'Architecture, Design; Review',
          scheduledAt: '2027-08-15T09:30:00.000Z',
          durationMinutes: 90,
          timezone: 'UTC',
          mode: 'video',
          meetingLink: 'https://meet.google.com/abc-defg-hij',
          instructions: 'Line 1\nLine 2; bring notes, diagrams\\flowcharts',
          interviewers: [{ name: 'Sam Panelist', email: 'sam@acme.io' }],
          status: 'scheduled',
          rescheduleHistory: [],
        },
        {
          roleTitle: 'Staff Engineer',
          companyName: 'Acme, Inc.',
          candidateName: 'Alice Candidate',
          candidateEmail: 'alice@example.com',
        }
      )

      expect(rawIcs).toContain('BEGIN:VCALENDAR\r\n')
      expect(rawIcs).toContain('VERSION:2.0\r\n')
      expect(rawIcs).toContain('BEGIN:VEVENT\r\n')
      expect(rawIcs).toContain('DTSTART:20270815T093000Z\r\n')
      expect(rawIcs).toContain('DTEND:20270815T110000Z\r\n') // +90 mins
      expect(rawIcs).toContain('UID:int_ics_unit_1@skillbridge.io\r\n')
      expect(rawIcs).toContain('END:VEVENT\r\nEND:VCALENDAR\r\n')
      expect(escapeIcsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')

      const longLine = `DESCRIPTION:${'x'.repeat(120)}`
      const folded = foldIcsLine(longLine)
      for (const segment of folded.split('\r\n')) {
        expect(Buffer.byteLength(segment, 'utf8')).toBeLessThanOrEqual(75)
      }

      // HTTP endpoint test: schedule interview and download ICS
      const sched = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          applicationId: application.id,
          roundNumber: 1,
          roundName: 'Calendar Check Round',
          scheduledAt: '2027-08-20T12:00:00.000Z',
          durationMinutes: 45,
          mode: 'video',
        })
      const interviewId = sched.body.data.id

      const stuIcsRes = await request(app)
        .get(`/api/interviews/${interviewId}/ics`)
        .set('Authorization', `Bearer ${student.token}`)
      expect(stuIcsRes.status).toBe(200)
      expect(stuIcsRes.headers['content-type']).toContain('text/calendar')
      expect(stuIcsRes.text).toContain('BEGIN:VCALENDAR')
      expect(stuIcsRes.text).toContain('DTSTART:20270820T120000Z')
      expect(stuIcsRes.text).toContain('DTEND:20270820T124500Z')

      // Another student cannot download ICS (403)
      const otherStuIcs = await request(app)
        .get(`/api/interviews/${interviewId}/ics`)
        .set('Authorization', `Bearer ${otherStudent.token}`)
      expect(otherStuIcs.status).toBe(403)
    })
  })

  describe('G. Legacy Interview Data Migration (Idempotent & Safe)', () => {
    it('migrates embedded Application.interview records idempotently and handles malformed records safely', async () => {
      const { recruiter, student, otherStudent, job, application, otherApplication } =
        await seedRecruiterJobAndApplication()

      // Seed one valid legacy embedded interview and one malformed legacy embedded interview
      await Application.updateOne(
        { id: application.id },
        {
          $set: {
            interview: {
              id: 'legacy_int_1',
              date: '2027-09-01',
              time: '14:30',
              mode: 'video',
              link: 'https://meet.google.com/legacy-1',
              instructions: 'Bring portfolio',
              scheduledAt: '2027-08-01T00:00:00.000Z',
            },
          },
        }
      )

      await Application.updateOne(
        { id: otherApplication.id },
        {
          $set: {
            interview: {
              id: 'legacy_int_malformed',
              date: 'not-a-valid-date',
              time: 'bad-time',
              mode: 'video',
              scheduledAt: 'also-invalid',
            },
          },
        }
      )

      const silentLogger = { log: () => {}, warn: () => {}, error: () => {} }
      const firstRun = await migrateLegacyInterviews({ dryRun: false, logger: silentLogger })
      expect(firstRun.migrated).toBe(1)
      expect(firstRun.failed).toBe(1)

      const migratedDoc = await Interview.findOne({ applicationId: application.id }).lean()
      expect(migratedDoc).toBeTruthy()
      expect(migratedDoc.meetingLink).toBe('https://meet.google.com/legacy-1')
      expect(migratedDoc.instructions).toBe('Bring portfolio')
      expect(migratedDoc.legacyMigrated).toBe(true)
      expect(migratedDoc.studentId).toBe(student.user.id)
      expect(migratedDoc.recruiterId).toBe(recruiter.user.id)
      expect(migratedDoc.jobId).toBe(job.id)

      // Original embedded interview is preserved non-destructively
      const origApp = await Application.findOne({ id: application.id }).lean()
      expect(origApp.interview.link).toBe('https://meet.google.com/legacy-1')

      // Running migration a second time skips already migrated record without creating duplicates
      const secondRun = await migrateLegacyInterviews({ dryRun: false, logger: silentLogger })
      expect(secondRun.migrated).toBe(0)
      expect(secondRun.skipped).toBe(1)
      expect(secondRun.failed).toBe(1)

      const totalCount = await Interview.countDocuments({ applicationId: application.id })
      expect(totalCount).toBe(1)
    })
  })
})
