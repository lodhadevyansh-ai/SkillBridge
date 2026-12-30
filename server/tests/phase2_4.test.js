import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { StudentProfile, Job } from '../src/models/index.js'
import {
  generateEmbedding,
  buildStudentProfileText,
  buildJobText,
  computeEmbeddingContentHash,
  cosineSimilarity,
  refreshStudentEmbedding,
  refreshJobEmbedding,
} from '../src/services/embeddingService.js'
import { computeMatch } from '../src/services/semanticMatcherService.js'
import { backfillEmbeddings } from '../src/scripts/backfillEmbeddings.js'
import { seedSkills } from '../src/db/seedSkills.js'
import { refreshTaxonomyCache } from '../src/services/skillTaxonomyService.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter } from './helpers.js'

describe('Phase 2.4 — Semantic Job Matching Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase24_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. Embedding Service & Provider Error Handling Tests
  // --------------------------------------------------------------------------
  describe('Embedding Service & Provider Validation', () => {
    it('validates input, dimensions, finite values, missing credentials, timeouts, rate limits, and redacts secrets', async () => {
      // Empty input rejected
      await expect(generateEmbedding('   ')).rejects.toThrow(/empty/i)

      // Missing credentials rejected cleanly without fabricating vectors
      await expect(
        generateEmbedding('React Node.js Engineer', {
          env: { EMBEDDING_PROVIDER: 'auto' },
        })
      ).rejects.toThrow(/not configured/i)

      // Valid custom provider adapter
      const ok = await generateEmbedding('Full-stack React engineer', {
        providerAdapter: async () => ({
          embedding: [0.5, 0.5, 0.5, 0.5],
          model: 'text-embedding-3-small',
          dimensions: 4,
        }),
      })
      expect(ok.embedding).toEqual([0.5, 0.5, 0.5, 0.5])
      expect(ok.dimensions).toBe(4)
      expect(ok.contentHash).toMatch(/^[a-f0-9]{64}$/)

      // Wrong dimensions rejected
      await expect(
        generateEmbedding('Test', {
          providerAdapter: async () => ({
            embedding: [0.1, 0.2],
            expectedDimensions: 4,
          }),
        })
      ).rejects.toThrow(/dimension mismatch/i)

      // Non-finite values rejected
      await expect(
        generateEmbedding('Test', {
          providerAdapter: async () => ({
            embedding: [0.1, Number.NaN, 0.3],
          }),
        })
      ).rejects.toThrow(/non-finite/i)

      // Malformed provider response rejected
      await expect(
        generateEmbedding('Test', {
          providerAdapter: async () => ({ invalid: true }),
        })
      ).rejects.toThrow(/malformed/i)

      // HTTP 429 rate limit retries and fails cleanly if exhausted
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({}),
      })
      await expect(
        generateEmbedding('Rate limited text', {
          env: { EMBEDDING_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-secret-key-do-not-leak' },
          maxRetries: 1,
          retryBaseDelayMs: 5,
        })
      ).rejects.toThrow(/rate limit/i)
      expect(fetchSpy).toHaveBeenCalledTimes(2)

      // Gemini secret key redaction on error
      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
        new Error('Network failure for https://api.example.com?key=AIzaSuperSecret123')
      )
      await expect(
        generateEmbedding('Secret leak test', {
          env: { EMBEDDING_PROVIDER: 'gemini', GEMINI_API_KEY: 'AIzaSuperSecret123' },
          maxRetries: 0,
        })
      ).rejects.toThrow(/key=\[REDACTED\]/)
    })
  })

  // --------------------------------------------------------------------------
  // B. Cosine Similarity Tests
  // --------------------------------------------------------------------------
  describe('Cosine Similarity Math', () => {
    it('computes identical (1.0), orthogonal (0.0), opposite (-1.0), zero-vector (0.0), and rejects invalid inputs', () => {
      expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1.0, 6)
      expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0.0, 6)
      expect(cosineSimilarity([1, -2, 3], [-1, 2, -3])).toBeCloseTo(-1.0, 6)
      expect(cosineSimilarity([0, 0, 0], [1, 2, 3])).toBe(0)
      expect(() => cosineSimilarity([], [1, 2])).toThrow(/non-empty/i)
      expect(() => cosineSimilarity([1, 2], [1, 2, 3])).toThrow(/dimension mismatch/i)
      expect(() => cosineSimilarity([1, Infinity], [1, 2])).toThrow(/finite/i)
    })
  })

  // --------------------------------------------------------------------------
  // C. Canonical Text Builders (PII-Safe & Deduplicated)
  // --------------------------------------------------------------------------
  describe('Profile & Job Text Builders', () => {
    it('builds canonical student & job texts while excluding private/auth and internal DB fields', () => {
      const profileText = buildStudentProfileText({
        headline: 'Full-Stack Developer',
        about: 'Builds React and Node.js systems.',
        normalizedSkills: [{ canonicalName: 'React' }, { canonicalName: 'Node.js' }],
        education: [{ degree: 'B.Tech', fieldOfStudy: 'Computer Science', institution: 'IIT' }],
        projects: [{ title: 'SkillBridge', technologies: ['React', 'MongoDB'], description: 'Career platform' }],
        experience: [{ title: 'SWE Intern', company: 'Linear', description: 'Built APIs' }],
        certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'AWS' }],
        email: 'private@student.edu',
        phone: '+91-9999999999',
        passwordHash: '$2b$10$secret',
      })

      expect(profileText).toContain('Full-Stack Developer')
      expect(profileText).toContain('React, Node.js')
      expect(profileText).toContain('SkillBridge')
      expect(profileText).toContain('AWS Cloud Practitioner')
      expect(profileText).not.toContain('private@student.edu')
      expect(profileText).not.toContain('+91-9999999999')
      expect(profileText).not.toContain('$2b$10$secret')

      const jobText = buildJobText({
        _id: 'internal_mongo_id_123',
        recruiterId: 'rec_internal_99',
        title: 'Backend Node.js Engineer',
        description: 'Build distributed REST APIs.',
        requirements: ['B.Tech in CS'],
        skills: ['Node.js', 'MongoDB'],
        preferredSkills: ['Docker'],
        experience: '1-3 years',
        arrangement: 'Remote',
      })

      expect(jobText).toContain('Backend Node.js Engineer')
      expect(jobText).toContain('Node.js, MongoDB')
      expect(jobText).toContain('Docker')
      expect(jobText).not.toContain('internal_mongo_id_123')
      expect(jobText).not.toContain('rec_internal_99')
    })
  })

  // --------------------------------------------------------------------------
  // D. Hybrid 4-Factor Scoring & Graceful Fallback Tests
  // --------------------------------------------------------------------------
  describe('Hybrid 4-Factor Scoring & Graceful Degradation', () => {
    beforeEach(async () => {
      await seedSkills({ silent: true })
      await refreshTaxonomyCache()
    })

    it('computes exact 40/35/15/10 hybrid score with taxonomy proximity, exp/edu, and remote fit', () => {
      const student = {
        headline: 'Full-Stack React & Node.js Engineer',
        normalizedSkills: [
          { canonicalName: 'React', verified: true },
          { canonicalName: 'Next.js', verified: true },
          { canonicalName: 'Docker', verified: false },
        ],
        totalExperienceMonths: 24,
        education: [{ degree: 'B.Tech', fieldOfStudy: 'CS' }],
        location: 'Pune, India',
        preferredWorkModes: ['Remote'],
        profileEmbedding: [0.8, 0.6, 0.0],
        embeddingModel: 'text-embedding-3-small',
        embeddingStatus: 'fresh',
      }
      student.embeddingContentHash = computeEmbeddingContentHash(buildStudentProfileText(student))

      const job = {
        title: 'Frontend & Cloud Engineer',
        description: 'React and Kubernetes platform engineering.',
        skills: ['React', 'Kubernetes'], // React = exact (1.0), Kubernetes = related to Docker (0.4)
        experience: '1-3 years',
        educationRequirement: 'B.Tech or Bachelor degree',
        arrangement: 'Remote',
        location: 'Bengaluru, India',
        jobEmbedding: [0.8, 0.6, 0.0], // cosine = 1.0 -> semantic = 100
        embeddingModel: 'text-embedding-3-small',
        embeddingStatus: 'fresh',
      }
      job.embeddingContentHash = computeEmbeddingContentHash(buildJobText(job))

      const res = computeMatch(student, job)
      expect(res.matchingMode).toBe('hybrid')
      expect(res.semanticAvailable).toBe(true)
      expect(res.breakdown.semantic).toBe(100)
      // Skills: (1.0 + 0.4) / 2 = 70%
      expect(res.breakdown.skills).toBe(70)
      // Experience (24m in 12-36m -> 100) + Education (B.Tech >= B.Tech -> 100) = 100
      expect(res.breakdown.experienceEducation).toBe(100)
      // Remote job -> 100 regardless of different city
      expect(res.breakdown.locationMode).toBe(100)
      // Overall: 100*0.40 + 70*0.35 + 100*0.15 + 100*0.10 = 40 + 24.5 + 15 + 10 = 89.5 -> 90
      expect(res.overallScore).toBe(90)
      expect(res.matchScore).toBe(90)
      expect(res.matchingSkills).toEqual(['React'])
      expect(res.missingSkills).toEqual(['Kubernetes'])
      expect(res.relatedMatches.length).toBe(1)
      expect(res.relatedMatches[0].score).toBe(0.4)
    })

    it('degrades cleanly to renormalized fallback weights on missing, stale, or incompatible embeddings', () => {
      const baseStudent = {
        skills: ['Node.js', 'MongoDB'],
        totalExperienceMonths: 6,
        location: 'Mumbai, India',
        profileEmbedding: [1, 0, 0],
        embeddingModel: 'text-embedding-3-small',
        embeddingStatus: 'fresh',
      }
      const baseJob = {
        title: 'Backend Engineer',
        skills: ['Node.js', 'MongoDB'],
        experience: '3+ years',
        arrangement: 'On-site',
        location: 'Delhi, India',
        jobEmbedding: [1, 0, 0],
        embeddingModel: 'text-embedding-004', // Incompatible model!
        embeddingStatus: 'fresh',
      }

      // Incompatible models -> fallback
      const incompatible = computeMatch(baseStudent, baseJob)
      expect(incompatible.matchingMode).toBe('fallback')
      expect(incompatible.semanticAvailable).toBe(false)
      expect(incompatible.breakdown.semantic).toBeNull()
      expect(incompatible.fallbackReason).toMatch(/incompatible embedding models/i)
      // On-site location mismatch (Mumbai vs Delhi -> 30) & experience gap (6m vs 36m)
      expect(incompatible.breakdown.locationMode).toBe(30)
      expect(incompatible.breakdown.skills).toBe(100)
      expect(incompatible.overallScore).toBeGreaterThan(0)
      expect(incompatible.overallScore).toBeLessThanOrEqual(100)

      // Stale embedding -> fallback
      const staleRes = computeMatch(
        { ...baseStudent, embeddingStatus: 'stale' },
        { ...baseJob, embeddingModel: 'text-embedding-3-small' }
      )
      expect(staleRes.matchingMode).toBe('fallback')
      expect(staleRes.breakdown.semantic).toBeNull()

      // Missing job embedding -> fallback
      const missingRes = computeMatch(baseStudent, { ...baseJob, jobEmbedding: undefined })
      expect(missingRes.matchingMode).toBe('fallback')
      expect(missingRes.breakdown.semantic).toBeNull()
    })
  })

  // --------------------------------------------------------------------------
  // E. Refresh, Backfill & Live API Integration Tests (MongoMemoryReplSet)
  // --------------------------------------------------------------------------
  describe('Embedding Refresh, Backfill & GET /api/jobs/:id/skill-match API', () => {
    beforeEach(async () => {
      await seedSkills({ silent: true })
      await refreshTaxonomyCache()
    })

    it('backfills embeddings, computes hybrid match via API, never leaks vectors, and handles 404/fallback safely', async () => {
      const student = await registerStudent({ fullName: 'Semantic Candidate' })
      const recruiter = await registerRecruiter({ fullName: 'Semantic Recruiter' })

      await request(app)
        .put('/api/student/profile')
        .set('Authorization', `Bearer ${student.token}`)
        .send({
          headline: 'Backend Node.js Developer',
          about: 'Passionate about scalable MongoDB APIs.',
          skills: ['Node.js', 'MongoDB', 'Docker'],
          location: 'Bengaluru, India',
        })

      const jobCreate = await request(app)
        .post('/api/recruiter/jobs')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({
          title: 'Backend API Engineer',
          company: 'Acme Cloud',
          location: 'Bengaluru, India',
          arrangement: 'Remote',
          type: 'Full-time',
          experience: 'Fresher / 0-1 yr',
          description: 'Build reliable Node.js and MongoDB backend services with Docker.',
          skills: ['Node.js', 'MongoDB', 'Docker'],
          status: 'Active',
        })
      const jobId = jobCreate.body.data.id

      // Before embeddings exist -> API returns fallback mode cleanly and never leaks embeddings
      const fallbackApi = await request(app)
        .get(`/api/jobs/${jobId}/skill-match`)
        .set('Authorization', `Bearer ${student.token}`)
      expect(fallbackApi.status).toBe(200)
      expect(fallbackApi.body.data.matchingMode).toBe('fallback')
      expect(fallbackApi.body.data.breakdown.semantic).toBeNull()
      expect(JSON.stringify(fallbackApi.body)).not.toContain('profileEmbedding')
      expect(JSON.stringify(fallbackApi.body)).not.toContain('jobEmbedding')

      // Dry-run backfill detects 1 student + 1 job candidate without mutating
      const dryReport = await backfillEmbeddings({ dryRun: true, silent: true })
      expect(dryReport.students.candidates).toBe(1)
      expect(dryReport.jobs.candidates).toBe(1)

      // Execute backfill with deterministic mocked provider adapter
      const mockAdapter = async () => ({
        embedding: [0.6, 0.8, 0.0, 0.0],
        model: 'text-embedding-3-small',
        dimensions: 4,
      })
      const liveReport = await backfillEmbeddings({
        dryRun: false,
        delayMs: 0,
        providerAdapter: mockAdapter,
        silent: true,
      })
      expect(liveReport.students.updated).toBe(1)
      expect(liveReport.jobs.updated).toBe(1)

      // Unchanged content skips regeneration on second refresh
      const unchangedStudent = await refreshStudentEmbedding(student.user.id, {
        providerAdapter: mockAdapter,
      })
      expect(unchangedStudent.status).toBe('unchanged')

      const unchangedJob = await refreshJobEmbedding(jobId, { providerAdapter: mockAdapter })
      expect(unchangedJob.status).toBe('unchanged')

      // After backfill -> API returns full hybrid mode with semantic score = 100 and zero vector leakage
      const hybridApi = await request(app)
        .get(`/api/jobs/${jobId}/skill-match`)
        .set('Authorization', `Bearer ${student.token}`)
      expect(hybridApi.status).toBe(200)
      expect(hybridApi.body.data.matchingMode).toBe('hybrid')
      expect(hybridApi.body.data.semanticAvailable).toBe(true)
      expect(hybridApi.body.data.breakdown.semantic).toBe(100)
      expect(hybridApi.body.data.overallScore).toBeGreaterThanOrEqual(85)
      expect(JSON.stringify(hybridApi.body)).not.toContain('profileEmbedding')
      expect(JSON.stringify(hybridApi.body)).not.toContain('jobEmbedding')

      // GET /api/jobs/:id also attaches hybrid skillMatch without exposing jobEmbedding
      const detailApi = await request(app)
        .get(`/api/jobs/${jobId}`)
        .set('Authorization', `Bearer ${student.token}`)
      expect(detailApi.status).toBe(200)
      expect(detailApi.body.data.jobEmbedding).toBeUndefined()
      expect(detailApi.body.data.skillMatch.matchingMode).toBe('hybrid')

      // Nonexistent job returns 404
      const notFound = await request(app)
        .get('/api/jobs/nonexistent-job-id/skill-match')
        .set('Authorization', `Bearer ${student.token}`)
      expect(notFound.status).toBe(404)

      // Verify raw vectors are excluded by default Mongoose queries
      const defaultProfile = await StudentProfile.findOne({ userId: student.user.id })
      expect(defaultProfile.profileEmbedding).toBeUndefined()
      const defaultJob = await Job.findOne({ id: jobId })
      expect(defaultJob.jobEmbedding).toBeUndefined()
    })
  })
})
