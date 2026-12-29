import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { RefreshToken } from '../src/models/index.js'
import { cloudinaryService } from '../src/services/cloudinaryService.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createAdminUser, createRecruiterJob } from './helpers.js'

// Build a minimal valid PDF binary buffer (%PDF-1.4 signature)
function createValidPdfBuffer() {
  return Buffer.from(
    '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
    'utf-8'
  )
}

// Build a minimal valid ZIP buffer containing word/document.xml & [Content_Types].xml (valid DOCX structure)
function createMinimalDocxBuffer() {
  const entries = [
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    },
    {
      name: 'word/document.xml',
      content: '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Resume</w:t></w:r></w:p></w:body></w:document>',
    },
  ]

  const localParts = []
  const centralParts = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8')
    const dataBuf = Buffer.from(entry.content, 'utf-8')

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0, 6)
    localHeader.writeUInt16LE(0, 8) // stored (no compression)
    localHeader.writeUInt32LE(dataBuf.length, 18)
    localHeader.writeUInt32LE(dataBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBuf, dataBuf)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0, 8)
    centralHeader.writeUInt16LE(0, 10)
    centralHeader.writeUInt32LE(dataBuf.length, 20)
    centralHeader.writeUInt32LE(dataBuf.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + dataBuf.length
  }

  const centralDir = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)

  return Buffer.concat([...localParts, centralDir, eocd])
}

describe('Backend Security, Role Isolation, IDOR & Upload Validation Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('security_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  it('enforces strict role isolation across student, recruiter, admin, and unauthenticated requests', async () => {
    const student = await registerStudent()
    const recruiter = await registerRecruiter()
    const admin = await createAdminUser()

    // Unauthenticated -> 401
    expect((await request(app).get('/api/student/dashboard')).status).toBe(401)
    expect((await request(app).get('/api/recruiter/dashboard')).status).toBe(401)
    expect((await request(app).get('/api/admin/dashboard')).status).toBe(401)

    // Student blocked from recruiter & admin -> 403
    expect(
      (await request(app).get('/api/recruiter/dashboard').set('Authorization', `Bearer ${student.token}`)).status
    ).toBe(403)
    expect(
      (await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${student.token}`)).status
    ).toBe(403)

    // Recruiter blocked from student & admin -> 403
    expect(
      (await request(app).get('/api/student/dashboard').set('Authorization', `Bearer ${recruiter.token}`)).status
    ).toBe(403)
    expect(
      (await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${recruiter.token}`)).status
    ).toBe(403)

    // Admin accesses admin workspace cleanly
    expect(
      (await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${admin.token}`)).status
    ).toBe(200)
  })

  it('prevents cross-account IDOR on applications, sessions, recruiter jobs, and candidate records', async () => {
    const studentA = await registerStudent({ fullName: 'Student A' })
    const studentB = await registerStudent({ fullName: 'Student B' })
    const recruiterA = await registerRecruiter({ companyName: 'Company A' })
    const recruiterB = await registerRecruiter({ companyName: 'Company B' })

    const { job: jobA } = await createRecruiterJob(recruiterA.token, { title: 'Private Role A' })

    // Student A applies to Recruiter A's job
    const applyRes = await request(app)
      .post(`/api/jobs/${jobA.id}/apply`)
      .set('Authorization', `Bearer ${studentA.token}`)
      .send({ resumeName: 'StudentA_Resume.pdf' })
    expect(applyRes.status).toBe(201)
    const appId = (applyRes.body.data || applyRes.body.application).id

    // Student B CANNOT view or withdraw Student A's application
    const idorAppGet = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${studentB.token}`)
    expect([403, 404]).toContain(idorAppGet.status)

    const idorWithdraw = await request(app)
      .post(`/api/applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${studentB.token}`)
      .send({ reason: 'Unauthorized hijack' })
    expect([403, 404]).toContain(idorWithdraw.status)

    // Student B CANNOT revoke Student A's refresh session
    const studentASession = await RefreshToken.findOne({ userId: studentA.user.id }).lean()
    const idorSession = await request(app)
      .delete(`/api/auth/sessions/${studentASession._id}`)
      .set('Authorization', `Bearer ${studentB.token}`)
    expect([403, 404]).toContain(idorSession.status)

    // Recruiter B CANNOT read, edit, close, or delete Recruiter A's job
    const idorJobGet = await request(app)
      .get(`/api/recruiter/jobs/${jobA.id}`)
      .set('Authorization', `Bearer ${recruiterB.token}`)
    expect([403, 404]).toContain(idorJobGet.status)

    const idorJobPut = await request(app)
      .put(`/api/recruiter/jobs/${jobA.id}`)
      .set('Authorization', `Bearer ${recruiterB.token}`)
      .send({ title: 'Hijacked Title' })
    expect([403, 404]).toContain(idorJobPut.status)

    // Recruiter B CANNOT inspect or update stage of Recruiter A's candidate
    const idorCand = await request(app)
      .get(`/api/recruiter/candidates/${appId}`)
      .set('Authorization', `Bearer ${recruiterB.token}`)
    expect([403, 404]).toContain(idorCand.status)

    const idorStage = await request(app)
      .patch(`/api/recruiter/candidates/${appId}/stage`)
      .set('Authorization', `Bearer ${recruiterB.token}`)
      .send({ stage: 'rejected' })
    expect([403, 404]).toContain(idorStage.status)
  })

  it('validates binary PDF/DOCX magic bytes, rejects spoofed executables & oversized files, and blocks cross-student resume access', async () => {
    const studentA = await registerStudent({ fullName: 'Resume Owner' })
    const studentB = await registerStudent({ fullName: 'Other Student' })

    // Mock only Cloudinary external network calls; real Multer + file-type + authorization middleware runs
    vi.spyOn(cloudinaryService, 'uploadBuffer').mockResolvedValue({
      publicId: 'skillbridge/resumes/mock_public_id',
      bytes: 128,
      format: 'pdf',
    })
    vi.spyOn(cloudinaryService, 'generateSignedDownloadUrl').mockReturnValue(
      'https://res.cloudinary.com/demo/raw/authenticated/s--signed--/mock_public_id'
    )

    // 1. Unauthenticated upload rejected -> 401
    const unauthUpload = await request(app)
      .post('/api/student/resumes')
      .attach('resume', createValidPdfBuffer(), { filename: 'cv.pdf', contentType: 'application/pdf' })
    expect(unauthUpload.status).toBe(401)

    // 2. Missing file rejected -> 400
    const missingUpload = await request(app)
      .post('/api/student/resumes')
      .set('Authorization', `Bearer ${studentA.token}`)
      .send({})
    expect(missingUpload.status).toBe(400)

    // 3. Executable (MZ header) renamed as .pdf rejected -> 400
    const fakeExeAsPdf = Buffer.concat([Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'binary'), Buffer.alloc(64)])
    const spoofedRes = await request(app)
      .post('/api/student/resumes')
      .set('Authorization', `Bearer ${studentA.token}`)
      .attach('resume', fakeExeAsPdf, { filename: 'malware.pdf', contentType: 'application/pdf' })
    expect(spoofedRes.status).toBe(400)

    // 4. Plain text / invalid signature rejected -> 400
    const txtRes = await request(app)
      .post('/api/student/resumes')
      .set('Authorization', `Bearer ${studentA.token}`)
      .attach('resume', Buffer.from('Just plain text, not a PDF'), {
        filename: 'notes.pdf',
        contentType: 'application/pdf',
      })
    expect(txtRes.status).toBe(400)

    // 5. Oversized > 5 MB rejected -> 400/413
    const oversizedPdf = Buffer.concat([createValidPdfBuffer(), Buffer.alloc(5 * 1024 * 1024 + 1024)])
    const bigRes = await request(app)
      .post('/api/student/resumes')
      .set('Authorization', `Bearer ${studentA.token}`)
      .attach('resume', oversizedPdf, { filename: 'huge.pdf', contentType: 'application/pdf' })
    expect([400, 413]).toContain(bigRes.status)

    // 6. Valid PDF upload succeeds -> 201
    const pdfRes = await request(app)
      .post('/api/student/resumes')
      .set('Authorization', `Bearer ${studentA.token}`)
      .attach('resume', createValidPdfBuffer(), { filename: 'valid_resume.pdf', contentType: 'application/pdf' })
    expect(pdfRes.status).toBe(201)
    const resumeId = (pdfRes.body.data || pdfRes.body.resume).id

    // 7. Valid DOCX upload succeeds -> 201
    const docxRes = await request(app)
      .post('/api/student/resumes')
      .set('Authorization', `Bearer ${studentA.token}`)
      .attach('resume', createMinimalDocxBuffer(), {
        filename: 'valid_resume.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
    expect(docxRes.status).toBe(201)

    // 8. Owner can retrieve signed download URL -> 200
    const ownerAccess = await request(app)
      .get(`/api/student/resumes/${resumeId}/access`)
      .set('Authorization', `Bearer ${studentA.token}`)
    expect(ownerAccess.status).toBe(200)

    // 9. Another student CANNOT access Student A's resume -> 403/404
    const idorResume = await request(app)
      .get(`/api/student/resumes/${resumeId}/access`)
      .set('Authorization', `Bearer ${studentB.token}`)
    expect([403, 404]).toContain(idorResume.status)
  })
})
