import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { StudentProfile } from '../src/models/index.js'
import {
  normalizeSkills,
  calculateTotalExperienceMonths,
  calculateEnrichedProfileStrength,
  enrichProfile,
} from '../src/services/profileIntelligenceService.js'
import { inferPrimaryDomain } from '../src/services/domainInferenceService.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent } from './helpers.js'

describe('Phase 2.2 — Candidate Profile Intelligence Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase22_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. Skill Normalization & Provenance Unit Tests
  // --------------------------------------------------------------------------
  describe('Skill Normalization & Deduplication', () => {
    it('merges React.js/react/ReactJS and NodeJS/Node.js, preserves unknown skills, and never downgrades verified skills', () => {
      const existing = normalizeSkills(['React', 'CustomQuantumDSL'], {
        defaultSource: 'manual',
        defaultVerified: true,
      })

      // Unverified parsed duplicates arrive alongside new variants and empty/invalid inputs
      const merged = normalizeSkills(['React.js', 'react', 'ReactJS', 'NodeJS', 'Node.js', '', '   ', null], {
        existingNormalized: existing,
        defaultSource: 'parsed',
        defaultVerified: false,
      })

      const reactEntries = merged.filter((s) => s.canonicalName === 'React')
      expect(reactEntries.length).toBe(1)
      expect(reactEntries[0].category).toBe('Frontend Development')
      // Verified manual skill is NOT downgraded by unverified parsed duplicate
      expect(reactEntries[0].verified).toBe(true)
      expect(reactEntries[0].sources).toEqual(expect.arrayContaining(['manual', 'parsed']))

      const nodeEntries = merged.filter((s) => s.canonicalName === 'Node.js')
      expect(nodeEntries.length).toBe(1)
      expect(nodeEntries[0].category).toBe('Backend Development')
      expect(nodeEntries[0].verified).toBe(false)
      expect(nodeEntries[0].source).toBe('parsed')

      // Unknown skill is preserved cleanly in 'Other'
      const custom = merged.find((s) => s.canonicalName === 'CustomQuantumDSL')
      expect(custom).toBeDefined()
      expect(custom.category).toBe('Other')
    })
  })

  // --------------------------------------------------------------------------
  // B. Experience Duration Calculation Unit Tests
  // --------------------------------------------------------------------------
  describe('Experience Duration Calculation (Inclusive Month Union)', () => {
    const fixedNow = new Date('2026-12-15T00:00:00.000Z')

    it('calculates single, non-overlapping, overlapping, identical, ongoing, and invalid date ranges without double-counting', () => {
      // Single period: Jan 2022 - Dec 2022 = 12 months
      expect(
        calculateTotalExperienceMonths(
          [{ startDate: '2022-01', endDate: '2022-12' }],
          fixedNow
        )
      ).toBe(12)

      // Same start & end month = 1 month
      expect(
        calculateTotalExperienceMonths(
          [{ startDate: '2023-05', endDate: '2023-05' }],
          fixedNow
        )
      ).toBe(1)

      // Overlapping periods: Jan 2022-Dec 2022 + Jul 2022-Jun 2023 = union Jan 2022-Jun 2023 = 18 months (NOT 24)
      expect(
        calculateTotalExperienceMonths(
          [
            { startDate: 'January 2022', endDate: 'December 2022' },
            { startDate: 'July 2022', endDate: 'June 2023' },
          ],
          fixedNow
        )
      ).toBe(18)

      // Identical simultaneous jobs = 6 months (NOT 12)
      expect(
        calculateTotalExperienceMonths(
          [
            { startDate: '2024-01', endDate: '2024-06' },
            { startDate: '2024-01', endDate: '2024-06' },
          ],
          fixedNow
        )
      ).toBe(6)

      // Ongoing employment (Jul 2026 - Present @ Dec 2026 = 6 months)
      expect(
        calculateTotalExperienceMonths(
          [{ startDate: '2026-07', current: true }],
          fixedNow
        )
      ).toBe(6)

      // Invalid ranges, missing end date (not current), and future start dates safely yield 0
      expect(
        calculateTotalExperienceMonths(
          [
            { startDate: '2024-06', endDate: '2024-01' }, // reversed
            { startDate: '2024-01' }, // missing endDate & not current
            { startDate: '2029-01', endDate: '2029-12' }, // future start
          ],
          fixedNow
        )
      ).toBe(0)
    })
  })

  // --------------------------------------------------------------------------
  // C. Primary Domain Inference Unit Tests
  // --------------------------------------------------------------------------
  describe('Primary Domain Detection', () => {
    it('infers Frontend, Backend, Full Stack, Machine Learning, and Other deterministically', () => {
      const feSkills = normalizeSkills(['React', 'TypeScript', 'CSS', 'Tailwind CSS'])
      expect(inferPrimaryDomain({ normalizedSkills: feSkills })).toBe('Frontend Engineering')

      const beSkills = normalizeSkills(['Node.js', 'Express', 'MongoDB', 'PostgreSQL'])
      expect(inferPrimaryDomain({ normalizedSkills: beSkills })).toBe('Backend Engineering')

      const fsSkills = normalizeSkills(['React', 'TypeScript', 'CSS', 'Node.js', 'Express', 'MongoDB'])
      expect(inferPrimaryDomain({ normalizedSkills: fsSkills })).toBe('Full Stack Development')

      const mlSkills = normalizeSkills(['Python', 'PyTorch', 'TensorFlow', 'Machine Learning'])
      expect(inferPrimaryDomain({ normalizedSkills: mlSkills })).toBe('Machine Learning')

      // Insufficient evidence -> Other
      expect(inferPrimaryDomain({ normalizedSkills: normalizeSkills(['Git']) })).toBe('Other')
    })
  })

  // --------------------------------------------------------------------------
  // D. Enriched Profile Strength Unit Tests
  // --------------------------------------------------------------------------
  describe('Enriched Profile Strength & Completeness Suggestions', () => {
    it('produces bounded 0..100 scores, ignores empty nested records, and caps total potential gains at 100', () => {
      const emptyResult = calculateEnrichedProfileStrength({})
      expect(emptyResult.overallScore).toBe(0)
      const emptyGainSum = emptyResult.suggestions.reduce((s, x) => s + x.potentialScoreGain, 0)
      expect(emptyResult.overallScore + emptyGainSum).toBeLessThanOrEqual(100)

      // Empty nested records should not earn points
      const fakeNested = calculateEnrichedProfileStrength({
        education: [{ institution: '' }],
        projects: [{ title: '' }],
        certifications: [{ name: '' }],
      })
      expect(fakeNested.sectionScores.education.score).toBe(0)
      expect(fakeNested.sectionScores.projects.score).toBe(0)
      expect(fakeNested.sectionScores.certifications.score).toBe(0)

      // Fully completed profile reaches 100 with 0 suggestions
      const fullProfile = {
        fullName: 'Aarav Sharma',
        email: 'aarav@uni.edu',
        phone: '9999999999',
        location: 'Bengaluru',
        headline: 'Full-Stack Engineer',
        about: 'Building scalable cloud-native web applications with React and Node.js.',
        normalizedSkills: normalizeSkills(['React', 'Node.js', 'MongoDB']),
        education: [{ institution: 'IIT Bombay', degree: 'B.Tech' }],
        experience: [{ company: 'Razorpay', title: 'SWE Intern', startDate: '2024-01', endDate: '2024-06' }],
        projects: [{ title: 'SkillBridge', description: 'ATS platform', technologies: ['React'] }],
        certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'AWS' }],
        resumeUploaded: true,
      }
      const fullResult = calculateEnrichedProfileStrength(fullProfile)
      expect(fullResult.overallScore).toBe(100)
      expect(fullResult.missingSections).toEqual([])
      expect(fullResult.suggestions).toEqual([])
    })
  })

  // --------------------------------------------------------------------------
  // E. API Integration & Security Tests (PUT profile + PATCH skills/verify)
  // --------------------------------------------------------------------------
  describe('Profile Update & Skill Verification APIs (MongoMemoryReplSet)', () => {
    it('enriches profile on PUT /api/student/profile and blocks client tampering of calculated fields', async () => {
      const student = await registerStudent({ fullName: 'Intelligence Tester' })

      const putRes = await request(app)
        .put('/api/student/profile')
        .set('Authorization', `Bearer ${student.token}`)
        .send({
          headline: 'Full-Stack Software Engineer',
          about: 'Building reliable MERN applications with automated test suites.',
          skills: ['React.js', 'react', 'NodeJS', 'MongoDB', 'TypeScript'],
          experience: [
            { company: 'Linear', title: 'SWE Intern', startDate: '2024-01', endDate: '2024-12' },
            { company: 'Stripe', title: 'Backend Intern', startDate: '2024-07', endDate: '2025-06' },
          ],
          // Attempted client tampering of server-calculated fields (must be ignored/stripped)
          totalExperienceMonths: 999,
          primaryDomain: 'CEO',
          profileStrength: 100,
        })

      expect(putRes.status).toBe(200)
      const data = putRes.body.data
      expect(data.skills).toEqual(expect.arrayContaining(['React', 'Node.js', 'MongoDB', 'TypeScript']))
      expect(data.skills.filter((s) => s === 'React').length).toBe(1)
      expect(data.totalExperienceMonths).toBe(18) // union of overlapping ranges, NOT 999
      expect(data.primaryDomain).toBe('Full Stack Development') // server-derived, NOT 'CEO'
      expect(data.profileStrength).toBeLessThan(100)
      expect(data.completeness.overallScore).toBe(data.profileStrength)
      expect(data.profileVersion).toBeGreaterThanOrEqual(2)
    })

    it('verifies and rejects parsed skills via PATCH /api/student/profile/skills/verify with strict ownership & validation', async () => {
      const studentA = await registerStudent({ fullName: 'Skill Owner' })
      const studentB = await registerStudent({ fullName: 'Other Student' })

      // Seed an unverified parsed skill and a manually verified skill on Student A
      const enriched = enrichProfile(
        {
          userId: studentA.user.id,
          fullName: 'Skill Owner',
          email: studentA.email,
          normalizedSkills: [
            { id: 'ns_react', rawName: 'React', canonicalName: 'React', category: 'Frontend', source: 'manual', sources: ['manual'], verified: true },
            { id: 'ns_docker', rawName: 'Docker', canonicalName: 'Docker', category: 'Cloud and DevOps', source: 'parsed', sources: ['parsed'], verified: false },
            { id: 'ns_redis', rawName: 'Redis', canonicalName: 'Redis', category: 'Database', source: 'parsed', sources: ['parsed'], verified: false },
          ],
        },
        { incomingSkills: [] }
      )
      await StudentProfile.findOneAndUpdate(
        { userId: studentA.user.id },
        { $set: enriched },
        { upsert: true }
      )

      // 1. Unauthenticated -> 401
      const unauth = await request(app)
        .patch('/api/student/profile/skills/verify')
        .send({ action: 'verify', skillIds: ['ns_docker'] })
      expect(unauth.status).toBe(401)

      // 2. Invalid action or injected field -> 400
      const badReq = await request(app)
        .patch('/api/student/profile/skills/verify')
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ action: 'hack', skillIds: ['ns_docker'] })
      expect(badReq.status).toBe(400)

      // 3. Cross-user isolation: Student B cannot verify Student A's skills -> 404 on Student B's own profile
      const crossUser = await request(app)
        .patch('/api/student/profile/skills/verify')
        .set('Authorization', `Bearer ${studentB.token}`)
        .send({ action: 'verify', skillIds: ['ns_docker'] })
      expect(crossUser.status).toBe(404)

      // 4. Student A verifies 'Docker'
      const verifyRes = await request(app)
        .patch('/api/student/profile/skills/verify')
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ action: 'verify', skillIds: ['ns_docker'] })
      expect(verifyRes.status).toBe(200)
      const dockerSkill = verifyRes.body.data.normalizedSkills.find((s) => s.canonicalName === 'Docker')
      expect(dockerSkill.verified).toBe(true)

      // 5. Student A rejects 'Redis' -> removed from normalizedSkills & flat skills
      const rejectRes = await request(app)
        .patch('/api/student/profile/skills/verify')
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ action: 'reject', skillIds: ['ns_redis'] })
      expect(rejectRes.status).toBe(200)
      expect(rejectRes.body.data.normalizedSkills.some((s) => s.canonicalName === 'Redis')).toBe(false)
      expect(rejectRes.body.data.skills).not.toContain('Redis')
      // Manually verified React remains intact
      expect(rejectRes.body.data.normalizedSkills.some((s) => s.canonicalName === 'React' && s.verified)).toBe(true)
    })
  })
})
