import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { ResumeParseJob, StudentProfile } from '../src/models/index.js'
import {
  extractResumeText,
  normalizeExtractedText,
  MAX_EXTRACTED_CHARS,
} from '../src/services/resumeTextExtractor.js'
import {
  parseResumeWithAi,
  deterministicResumeFallbackParser,
  computeTextHash,
} from '../src/services/resumeParserService.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent } from './helpers.js'

// Helper: build a real uncompressed DOCX ZIP buffer containing custom resume paragraphs
function createDocxBufferWithLines(lines) {
  const xmlEscape = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const paragraphs = lines
    .map((line) => `<w:p><w:r><w:t>${xmlEscape(line)}</w:t></w:r></w:p>`)
    .join('')

  const entries = [
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}</w:body></w:document>`,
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
    localHeader.writeUInt16LE(0, 8)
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

// Helper: build a valid minimal text-based PDF 1.4 buffer with 1 or more pages
function createPdfBufferWithPages(pagesText = ['']) {
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  const objects = []
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj')

  const pageObjNums = []
  const fontObjNum = 3 + pagesText.length * 2

  for (let i = 0; i < pagesText.length; i++) {
    const pageNum = 3 + i * 2
    const contentNum = pageNum + 1
    pageObjNums.push(`${pageNum} 0 R`)
    const streamBody = `BT /F1 12 Tf 50 750 Td (${esc(pagesText[i])}) Tj ET`
    objects.push(
      `${pageNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjNum} 0 R >> >> /Contents ${contentNum} 0 R >> endobj`
    )
    objects.push(
      `${contentNum} 0 obj << /Length ${Buffer.byteLength(streamBody, 'utf8')} >> stream\n${streamBody}\nendstream endobj`
    )
  }

  objects.splice(
    1,
    0,
    `2 0 obj << /Type /Pages /Kids [${pageObjNums.join(' ')}] /Count ${pagesText.length} >> endobj`
  )
  objects.push(`${fontObjNum} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`)

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += `${obj}\n`
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  return Buffer.from(pdf, 'utf8')
}

const SAMPLE_RESUME_LINES = [
  'Aarav Sharma',
  'Full-Stack Software Engineer',
  'https://github.com/aaravsharma https://linkedin.com/in/aaravsharma',
  'Skills',
  'JavaScript, TypeScript, React, Node.js, MongoDB, Docker, AWS',
  'Education',
  'IIT Bombay | B.Tech | Computer Science | 2021 - 2025 | CGPA: 9.1',
  'Experience',
  'Software Engineering Intern | Razorpay | Bengaluru | Present',
  '- Built high-throughput Node.js payment webhooks and React dashboards.',
  'Projects',
  'SkillBridge ATS: React and MongoDB recruitment platform https://github.com/aaravsharma/skillbridge',
  'Certifications',
  'AWS Certified Cloud Practitioner | Amazon Web Services | 2025 | https://aws.amazon.com/verify/123',
]

describe('Phase 2.1 — AI-Powered Resume Parsing Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase21_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. Document Extraction Unit Tests
  // --------------------------------------------------------------------------
  describe('Document Text Extraction (resumeTextExtractor.js)', () => {
    it('extracts clean text from valid single-page and multi-page PDFs and DOCX files', async () => {
      const pdfBuf = createPdfBufferWithPages([
        'Aarav Sharma Full-Stack Engineer Skills React Node.js MongoDB TypeScript',
        'Experience Software Intern at Razorpay built scalable microservices and APIs',
      ])
      const pdfResult = await extractResumeText(pdfBuf, 'application/pdf')
      expect(pdfResult.documentType).toBe('pdf')
      expect(pdfResult.extractedText).toContain('Aarav Sharma')
      expect(pdfResult.extractedText).toContain('Razorpay')
      expect(pdfResult.warnings).toEqual([])

      const docxBuf = createDocxBufferWithLines(SAMPLE_RESUME_LINES)
      const docxResult = await extractResumeText(
        docxBuf,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
      expect(docxResult.documentType).toBe('docx')
      expect(docxResult.extractedText).toContain('IIT Bombay')
      expect(docxResult.extractedText).toContain('AWS Certified Cloud Practitioner')
      expect(docxResult.warnings).toEqual([])
    })

    it('detects empty/scanned PDFs, rejects corrupted or unsupported files, and enforces 50,000 char cap', async () => {
      const scannedPdf = createPdfBufferWithPages(['   '])
      const scannedRes = await extractResumeText(scannedPdf, 'application/pdf')
      expect(scannedRes.characterCount).toBeLessThan(50)
      expect(scannedRes.warnings.some((w) => /scanned|image-only/i.test(w))).toBe(true)

      // Corrupted PDF
      await expect(
        extractResumeText(Buffer.from('%PDF-1.4\nGARBAGE_CORRUPTED_BINARY'), 'application/pdf')
      ).rejects.toThrow(/corrupted|unable to read/i)

      // Corrupted DOCX (PK header but invalid ZIP/DOCX)
      await expect(
        extractResumeText(
          Buffer.from('PK\x03\x04corrupted_not_a_real_docx_archive', 'binary'),
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
      ).rejects.toThrow(/unsupported|corrupted/i)

      // Unsupported plain text
      await expect(
        extractResumeText(Buffer.from('Plain text file'), 'text/plain')
      ).rejects.toThrow(/unsupported/i)

      // Whitespace normalization & 50,000 char limit
      expect(normalizeExtractedText('Hello\x00   world\r\n\r\n\r\nNext   line')).toBe(
        'Hello world\n\nNext line'
      )
      const hugeDocx = createDocxBufferWithLines([`Skills: ${'JavaScript '.repeat(6000)}`])
      const truncatedRes = await extractResumeText(hugeDocx)
      expect(truncatedRes.characterCount).toBeLessThanOrEqual(MAX_EXTRACTED_CHARS)
      expect(truncatedRes.warnings.some((w) => /truncated/i.test(w))).toBe(true)
    })
  })

  // --------------------------------------------------------------------------
  // B. AI Parser & Strict Zod Validation Unit Tests
  // --------------------------------------------------------------------------
  describe('AI Resume Parser & Zod Validation (resumeParserService.js)', () => {
    it('validates structured AI output and recovers JSON wrapped in markdown fences', async () => {
      const fencedProvider = vi.fn().mockResolvedValue(
        'Here is the extracted JSON:\n```json\n' +
          JSON.stringify({
            personalInfo: { fullName: 'Aarav Sharma', headline: 'Backend Engineer' },
            skills: ['Node.js', 'MongoDB'],
            education: [{ institution: 'IIT Delhi', degree: 'B.Tech' }],
            experience: [],
            projects: [],
            certifications: [{ name: 'MongoDB Associate', issuer: 'MongoDB', issueDate: '2025' }],
            confidenceScores: {
              skills: 0.95,
              education: 0.9,
              experience: 0.2,
              projects: 0.2,
              certifications: 0.88,
            },
          }) +
          '\n```'
      )

      const parsed = await parseResumeWithAi('Aarav Sharma Node.js MongoDB IIT Delhi', {
        providerAdapter: fencedProvider,
      })
      expect(parsed.skills).toEqual(['Node.js', 'MongoDB'])
      expect(parsed.certifications[0].name).toBe('MongoDB Associate')
      expect(parsed.confidenceScores.skills).toBe(0.95)
    })

    it('rejects malformed JSON, invalid confidence scores, unexpected properties, timeouts, and provider failures', async () => {
      // Malformed JSON
      await expect(
        parseResumeWithAi('Valid resume text', {
          providerAdapter: vi.fn().mockResolvedValue('not valid json at all'),
        })
      ).rejects.toThrow(/malformed JSON/i)

      // Out-of-range confidence score (> 1)
      await expect(
        parseResumeWithAi('Valid resume text', {
          providerAdapter: vi.fn().mockResolvedValue({
            skills: ['React'],
            confidenceScores: {
              skills: 1.5,
              education: 0.5,
              experience: 0.5,
              projects: 0.5,
              certifications: 0.5,
            },
          }),
        })
      ).rejects.toThrow(/schema/i)

      // Unexpected mass-assignment property rejected by .strict()
      await expect(
        parseResumeWithAi('Valid resume text', {
          providerAdapter: vi.fn().mockResolvedValue({
            skills: ['React'],
            role: 'admin',
            confidenceScores: {
              skills: 0.9,
              education: 0.5,
              experience: 0.5,
              projects: 0.5,
              certifications: 0.5,
            },
          }),
        })
      ).rejects.toThrow(/schema/i)

      // Provider timeout
      const timeoutErr = new Error('aborted')
      timeoutErr.name = 'AbortError'
      await expect(
        parseResumeWithAi('Valid resume text', {
          providerAdapter: vi.fn().mockRejectedValue(timeoutErr),
        })
      ).rejects.toThrow(/timed out/i)

      // Generic provider failure
      await expect(
        parseResumeWithAi('Valid resume text', {
          providerAdapter: vi.fn().mockRejectedValue(new Error('Upstream 500')),
        })
      ).rejects.toThrow(/failed/i)
    })
  })

  // --------------------------------------------------------------------------
  // C. End-to-End Integration, Human-in-the-Loop & IDOR Security Tests
  // --------------------------------------------------------------------------
  describe('Student Resume Parse APIs & IDOR Security (MongoMemoryReplSet)', () => {
    it('parses resume without auto-mutating profile, enforces IDOR isolation, merges approved sections once, and persists certifications', async () => {
      const studentA = await registerStudent({ fullName: 'Aarav Sharma' })
      const studentB = await registerStudent({ fullName: 'Unauthorized Student' })

      // Seed existing StudentProfile data that must be preserved during merge
      await request(app)
        .put('/api/student/profile')
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({
          headline: 'Existing Headline',
          skills: ['GraphQL', 'React'],
        })

      // 1. Upload real DOCX resume
      const docxBuf = createDocxBufferWithLines(SAMPLE_RESUME_LINES)
      const uploadRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${studentA.token}`)
        .attach('resume', docxBuf, {
          filename: 'Aarav_Resume.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      expect(uploadRes.status).toBe(201)
      const resumeId = (uploadRes.body.data || uploadRes.body.resume).id

      // 2. IDOR: Student B cannot parse Student A's resume
      const idorParse = await request(app)
        .post(`/api/student/resumes/${resumeId}/parse`)
        .set('Authorization', `Bearer ${studentB.token}`)
      expect(idorParse.status).toBe(404)

      // 3. Student A triggers parsing
      const parseRes = await request(app)
        .post(`/api/student/resumes/${resumeId}/parse`)
        .set('Authorization', `Bearer ${studentA.token}`)
      expect(parseRes.status).toBe(200)
      expect(parseRes.body.data.status).toBe('parsed')
      const parseJobId = parseRes.body.data.parseJobId

      // Verify SHA-256 rawTextHash stored (never raw text)
      const dbJob = await ResumeParseJob.findOne({ id: parseJobId }).lean()
      expect(dbJob.rawTextHash).toMatch(/^[a-f0-9]{64}$/)

      // CRITICAL: StudentProfile MUST NOT be auto-mutated before human approval
      const profileBeforeApply = await StudentProfile.findOne({ userId: studentA.user.id }).lean()
      expect(profileBeforeApply.skills).toEqual(['GraphQL', 'React'])
      expect(profileBeforeApply.certifications || []).toEqual([])

      // 4. Student A retrieves own parse job; Student B gets uniform 404
      const getRes = await request(app)
        .get(`/api/student/resumes/parse-jobs/${parseJobId}`)
        .set('Authorization', `Bearer ${studentA.token}`)
      expect(getRes.status).toBe(200)
      expect(getRes.body.data.extractedData.skills).toContain('MongoDB')

      const idorGet = await request(app)
        .get(`/api/student/resumes/parse-jobs/${parseJobId}`)
        .set('Authorization', `Bearer ${studentB.token}`)
      expect(idorGet.status).toBe(404)

      // 5. Invalid merge payload / mass-assignment attempt rejected with 400
      const badMerge = await request(app)
        .post(`/api/student/resumes/parse-jobs/${parseJobId}/apply`)
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ selectedSections: ['skills'], data: { skills: ['Docker'] }, role: 'admin' })
      expect(badMerge.status).toBe(400)

      // 6. IDOR: Student B cannot apply Student A's parse job
      const idorApply = await request(app)
        .post(`/api/student/resumes/parse-jobs/${parseJobId}/apply`)
        .set('Authorization', `Bearer ${studentB.token}`)
        .send({ selectedSections: ['skills'], data: { skills: ['Docker'] } })
      expect(idorApply.status).toBe(404)

      // 7. Student A applies approved sections (preserving existing GraphQL + deduplicating React)
      const applyRes = await request(app)
        .post(`/api/student/resumes/parse-jobs/${parseJobId}/apply`)
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({
          selectedSections: ['skills', 'education', 'certifications'],
          data: {
            skills: ['React', 'MongoDB', 'Docker'],
            education: [
              { institution: 'IIT Bombay', degree: 'B.Tech', fieldOfStudy: 'CS', endYear: '2025' },
            ],
            certifications: [
              {
                name: 'AWS Certified Cloud Practitioner',
                issuer: 'Amazon Web Services',
                issueDate: '2025',
                credentialUrl: 'https://aws.amazon.com/verify/123',
              },
            ],
          },
        })
      expect(applyRes.status).toBe(200)
      expect(applyRes.body.data.status).toBe('verified')
      expect(applyRes.body.data.verifiedAt).toBeTruthy()

      const updatedProfile = await StudentProfile.findOne({ userId: studentA.user.id }).lean()
      expect(updatedProfile.skills).toEqual(expect.arrayContaining(['GraphQL', 'React', 'MongoDB', 'Docker']))
      // React was not duplicated
      expect(updatedProfile.skills.filter((s) => s === 'React').length).toBe(1)
      expect(updatedProfile.certifications.length).toBe(1)
      expect(updatedProfile.certifications[0].name).toBe('AWS Certified Cloud Practitioner')
      expect(updatedProfile.profileStrength).toBeGreaterThan(20)

      // 8. Reapplying already verified parse job returns 409 without duplicates
      const reapplyRes = await request(app)
        .post(`/api/student/resumes/parse-jobs/${parseJobId}/apply`)
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ selectedSections: ['skills'], data: { skills: ['Python'] } })
      expect(reapplyRes.status).toBe(409)
    })

    it('marks scanned PDF parse job as failed and rejects applying a failed parse job', async () => {
      const student = await registerStudent()
      const scannedPdf = createPdfBufferWithPages(['   '])

      const uploadRes = await request(app)
        .post('/api/student/resumes')
        .set('Authorization', `Bearer ${student.token}`)
        .attach('resume', scannedPdf, { filename: 'scanned.pdf', contentType: 'application/pdf' })
      expect(uploadRes.status).toBe(201)
      const resumeId = (uploadRes.body.data || uploadRes.body.resume).id

      const parseRes = await request(app)
        .post(`/api/student/resumes/${resumeId}/parse`)
        .set('Authorization', `Bearer ${student.token}`)
      expect(parseRes.status).toBe(200)
      expect(parseRes.body.data.status).toBe('failed')
      expect(parseRes.body.data.warnings.length).toBeGreaterThan(0)

      const applyFailed = await request(app)
        .post(`/api/student/resumes/parse-jobs/${parseRes.body.data.parseJobId}/apply`)
        .set('Authorization', `Bearer ${student.token}`)
        .send({ selectedSections: ['skills'], data: { skills: ['React'] } })
      expect(applyFailed.status).toBe(400)
    })
  })

  // --------------------------------------------------------------------------
  // D. Deterministic Synthetic Extraction & Structured Parsing Benchmark
  // --------------------------------------------------------------------------
  describe('Synthetic Benchmark (Extraction vs Structured Parsing Accuracy)', () => {
    it('achieves >= 90% extraction and structured field accuracy across 3 synthetic resume fixtures', async () => {
      const fixtures = [
        {
          name: 'Full-Stack Engineer DOCX',
          buffer: createDocxBufferWithLines(SAMPLE_RESUME_LINES),
          mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          expectedTokens: ['Aarav Sharma', 'React', 'Node.js', 'MongoDB', 'IIT Bombay', 'Razorpay', 'AWS Certified Cloud Practitioner'],
          expectedSkills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'MongoDB', 'Docker', 'AWS'],
        },
        {
          name: 'ML Engineer DOCX',
          buffer: createDocxBufferWithLines([
            'Meera Nair',
            'Machine Learning Engineer',
            'Skills',
            'Python, PyTorch, TensorFlow, SQL, Docker, AWS',
            'Education',
            'IISc Bengaluru | M.Tech | AI | 2022 - 2024 | CGPA: 9.4',
            'Experience',
            'ML Intern | Google | Bengaluru | 2024',
            'Projects',
            'Resume Ranker: Python and PyTorch semantic search engine',
            'Certifications',
            'Deep Learning Specialization | Coursera | 2024',
          ]),
          mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          expectedTokens: ['Meera Nair', 'Python', 'PyTorch', 'IISc Bengaluru', 'Google', 'Deep Learning Specialization'],
          expectedSkills: ['Python', 'PyTorch', 'TensorFlow', 'SQL', 'Docker', 'AWS'],
        },
        {
          name: 'Backend Engineer PDF',
          buffer: createPdfBufferWithPages([
            'Rohan Verma Backend Engineer Skills Node.js Express MongoDB PostgreSQL Redis Docker Kubernetes Git',
          ]),
          mime: 'application/pdf',
          expectedTokens: ['Rohan Verma', 'Node.js', 'Express', 'MongoDB', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes'],
          expectedSkills: ['Node.js', 'Express', 'MongoDB', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes', 'Git'],
        },
      ]

      let totalTokens = 0
      let matchedTokens = 0
      let totalFields = 0
      let matchedFields = 0

      for (const fx of fixtures) {
        const extracted = await extractResumeText(fx.buffer, fx.mime)
        for (const tok of fx.expectedTokens) {
          totalTokens += 1
          if (extracted.extractedText.includes(tok)) matchedTokens += 1
        }

        const parsed = deterministicResumeFallbackParser(extracted.extractedText)
        for (const sk of fx.expectedSkills) {
          totalFields += 1
          if (parsed.skills.some((s) => s.toLowerCase() === sk.toLowerCase())) {
            matchedFields += 1
          }
        }
        expect(computeTextHash(extracted.extractedText)).toMatch(/^[a-f0-9]{64}$/)
      }

      const extractionAccuracy = (matchedTokens / totalTokens) * 100
      const structuredAccuracy = (matchedFields / totalFields) * 100
      console.log(
        `[BENCHMARK Phase 2.1] Fixtures=${fixtures.length}, ExtractionAccuracy=${extractionAccuracy.toFixed(1)}% (${matchedTokens}/${totalTokens}), StructuredSkillAccuracy=${structuredAccuracy.toFixed(1)}% (${matchedFields}/${totalFields})`
      )
      expect(extractionAccuracy).toBeGreaterThanOrEqual(90)
      expect(structuredAccuracy).toBeGreaterThanOrEqual(90)
    })
  })
})
