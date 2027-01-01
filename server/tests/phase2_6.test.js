import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { Job, StudentProfile, LearningRoadmap } from '../src/models/index.js'
import {
  computeJobSkillGap,
  computeRoleSkillGap,
  orderSkillsTopologically,
  calculateSkillPriority,
  generateMilestonesForSkill,
} from '../src/services/skillGapService.js'
import { seedSkills } from '../src/db/seedSkills.js'
import { refreshTaxonomyCache } from '../src/services/skillTaxonomyService.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter } from './helpers.js'

describe('Phase 2.6 — Skill Gap Analysis & Personalized Learning Roadmap Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase26_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
    await seedSkills({ silent: true })
    await refreshTaxonomyCache()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. Unit Tests: Gap Identification, Topological Sort, Demand & Milestones
  // --------------------------------------------------------------------------
  describe('Skill Gap Engine Unit Tests', () => {
    it('identifies matched/missing mandatory & preferred skills, ignores unverified parsed skills, and deduplicates aliases', () => {
      const profile = {
        normalizedSkills: [
          { canonicalName: 'JavaScript', slug: 'javascript', verified: true },
          { canonicalName: 'React', slug: 'react', verified: false }, // unverified -> must NOT count as verified!
        ],
      }
      const job = {
        id: 'job_u_1',
        title: 'Full Stack Engineer',
        company: 'Acme',
        skills: ['JavaScript', 'JS', 'React.js', 'ReactJS', 'Next.js'],
        preferredSkills: ['Docker', 'Kubernetes'],
      }

      const gap = computeJobSkillGap(profile, job)
      expect(gap.matchedMandatorySkills).toEqual(['JavaScript'])
      // React & Next.js deduplicated and missing (since React is unverified)
      expect(gap.missingMandatorySkills).toEqual(['React', 'Next.js'])
      expect(gap.missingPreferredSkills).toEqual(['Docker', 'Kubernetes'])

      // Prerequisite ordering: React before Next.js, Docker before Kubernetes; JavaScript NOT re-added (already verified!)
      const slugs = gap.missingSkills.map((s) => s.skillSlug)
      expect(slugs).not.toContain('javascript')
      expect(slugs.indexOf('react')).toBeLessThan(slugs.indexOf('next-js'))
      expect(slugs.indexOf('docker')).toBeLessThan(slugs.indexOf('kubernetes'))

      // Total estimated hours equals exact sum of roadmap skill hours
      const sumHours = gap.missingSkills.reduce((acc, sk) => acc + sk.estHours, 0)
      expect(gap.totalEstimatedHours).toBe(sumHours)
    })

    it('orders JavaScript -> React -> Next.js when none are owned, and handles cyclic prerequisites safely', () => {
      const { orderedSkills } = orderSkillsTopologically(
        [
          { skillSlug: 'next-js', canonicalName: 'Next.js', priority: 'High', priorityScore: 90, estHours: 20 },
        ],
        new Set()
      )
      const slugs = orderedSkills.map((s) => s.skillSlug)
      expect(slugs.indexOf('javascript')).toBeLessThan(slugs.indexOf('react'))
      expect(slugs.indexOf('react')).toBeLessThan(slugs.indexOf('next-js'))

      // Cyclic prerequisite graph handled safely without infinite loop
      const cyclic = orderSkillsTopologically(
        [
          { skillSlug: 'skill-a', canonicalName: 'Skill A', priority: 'High', priorityScore: 80, estHours: 8 },
          { skillSlug: 'skill-b', canonicalName: 'Skill B', priority: 'Medium', priorityScore: 60, estHours: 8 },
        ],
        new Set(),
        {
          customPrereqGraph: {
            'skill-a': ['skill-b'],
            'skill-b': ['skill-a'],
          },
        }
      )
      expect(cyclic.orderedSkills.length).toBe(2)
      expect(cyclic.unresolvedDependencies.some((msg) => /cyclic prerequisite/i.test(msg))).toBe(true)
    })

    it('computes real role-level market demand frequency, priority classification, and ordered milestones', () => {
      const jobs = [
        { id: 'j1', skills: ['React', 'TypeScript', 'CSS'], preferredSkills: ['Next.js'] },
        { id: 'j2', skills: ['React', 'TypeScript'], preferredSkills: ['Tailwind CSS'] },
        { id: 'j3', skills: ['React', 'JavaScript'], preferredSkills: [] },
        { id: 'j4', skills: ['React', 'CSS'], preferredSkills: ['Next.js'] },
      ]
      const profile = {
        normalizedSkills: [{ canonicalName: 'JavaScript', slug: 'javascript', verified: true }],
      }

      const roleGap = computeRoleSkillGap(profile, 'Frontend Developer', jobs)
      expect(roleGap.jobsAnalyzedCount).toBe(4)

      const reactItem = roleGap.missingSkills.find((s) => s.skillSlug === 'react')
      expect(reactItem.demandFrequency).toBe(100) // 4/4 jobs
      expect(reactItem.priority).toBe('High')

      const tsItem = roleGap.missingSkills.find((s) => s.skillSlug === 'typescript')
      expect(tsItem.demandFrequency).toBe(50) // 2/4 jobs

      const lowPref = calculateSkillPriority({ mode: 'role', isMandatory: false, demandFrequency: 10 })
      expect(lowPref.priority).toBe('Low')

      const milestones = generateMilestonesForSkill('react', 'React', 20)
      expect(milestones.map((m) => m.order)).toEqual([1, 2, 3, 4, 5])
      expect(milestones.reduce((s, m) => s + m.estimatedHours, 0)).toBe(20)
    })
  })

  // --------------------------------------------------------------------------
  // B. Backend API Integration, Ownership, Progress & Profile Sync Tests
  // --------------------------------------------------------------------------
  describe('GET /api/student/skill-gap & PATCH /api/student/skill-gap/:roadmapId/skills/:slug', () => {
    it('generates job-level & role-level roadmaps, rejects inactive jobs, enforces IDOR ownership, persists progress, and syncs completed skills to StudentProfile', async () => {
      const studentA = await registerStudent({ fullName: 'Learner A' })
      const studentB = await registerStudent({ fullName: 'Learner B' })
      const recruiter = await registerRecruiter({ fullName: 'Recruiter' })

      await request(app)
        .put('/api/student/profile')
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({
          headline: 'Aspiring Frontend Developer',
          skills: ['JavaScript'],
        })

      await Job.create([
        {
          id: 'job_active_fe',
          title: 'Frontend Developer',
          company: 'Linear',
          recruiterId: recruiter.user.id,
          type: 'Full-time',
          arrangement: 'Remote',
          location: 'Remote',
          skills: ['JavaScript', 'React', 'Next.js'],
          preferredSkills: ['Docker'],
          status: 'Active',
        },
        {
          id: 'job_closed_fe',
          title: 'Closed Frontend Role',
          company: 'OldCo',
          recruiterId: recruiter.user.id,
          type: 'Full-time',
          arrangement: 'Remote',
          location: 'Remote',
          skills: ['React'],
          status: 'Closed',
        },
      ])

      // Recruiter blocked (403)
      const recBlocked = await request(app)
        .get('/api/student/skill-gap?jobId=job_active_fe')
        .set('Authorization', `Bearer ${recruiter.token}`)
      expect(recBlocked.status).toBe(403)

      // Missing params -> 400
      const noParams = await request(app)
        .get('/api/student/skill-gap')
        .set('Authorization', `Bearer ${studentA.token}`)
      expect(noParams.status).toBe(400)

      // Inactive job rejected (400)
      const closedRes = await request(app)
        .get('/api/student/skill-gap?jobId=job_closed_fe')
        .set('Authorization', `Bearer ${studentA.token}`)
      expect(closedRes.status).toBe(400)
      expect(closedRes.body.code).toBe('JOB_NOT_ACTIVE')

      // Nonexistent job -> 404
      const missingJobRes = await request(app)
        .get('/api/student/skill-gap?jobId=does_not_exist')
        .set('Authorization', `Bearer ${studentA.token}`)
      expect(missingJobRes.status).toBe(404)

      // 1. Job-level roadmap generation
      const jobGapRes = await request(app)
        .get('/api/student/skill-gap?jobId=job_active_fe')
        .set('Authorization', `Bearer ${studentA.token}`)
      expect(jobGapRes.status).toBe(200)
      const roadmap = jobGapRes.body.data.roadmap
      expect(roadmap.mode).toBe('job')
      expect(roadmap.matchedMandatorySkills).toEqual(['JavaScript'])
      const slugs = roadmap.missingSkills.map((s) => s.skillSlug)
      expect(slugs.indexOf('react')).toBeLessThan(slugs.indexOf('next-js'))

      // 2. Role-level roadmap generation
      const roleGapRes = await request(app)
        .get('/api/student/skill-gap?role=Frontend%20Developer')
        .set('Authorization', `Bearer ${studentA.token}`)
      expect(roleGapRes.status).toBe(200)
      expect(roleGapRes.body.data.roadmap.mode).toBe('role')
      expect(roleGapRes.body.data.roadmap.jobsAnalyzedCount).toBe(1)

      // 3. Cross-student IDOR protection (Student B cannot update Student A's roadmap -> 403)
      const idorRes = await request(app)
        .patch(`/api/student/skill-gap/${roadmap.id}/skills/react`)
        .set('Authorization', `Bearer ${studentB.token}`)
        .send({ status: 'in_progress' })
      expect(idorRes.status).toBe(403)

      // 4. Skill absent from roadmap -> 404
      const absentSkill = await request(app)
        .patch(`/api/student/skill-gap/${roadmap.id}/skills/cobol`)
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ status: 'in_progress' })
      expect(absentSkill.status).toBe(404)

      // 5. Invalid status -> 400
      const badStatus = await request(app)
        .patch(`/api/student/skill-gap/${roadmap.id}/skills/react`)
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ status: 'mastered_instantly' })
      expect(badStatus.status).toBe(400)

      // 6. Update status to in_progress -> persists
      const inProg = await request(app)
        .patch(`/api/student/skill-gap/${roadmap.id}/skills/react`)
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ status: 'in_progress' })
      expect(inProg.status).toBe(200)
      expect(inProg.body.data.roadmap.missingSkills.find((s) => s.skillSlug === 'react').status).toBe(
        'in_progress'
      )

      // 7. Complete & sync React to StudentProfile -> adds canonical verified skill without duplicates
      const syncRes = await request(app)
        .patch(`/api/student/skill-gap/${roadmap.id}/skills/react`)
        .set('Authorization', `Bearer ${studentA.token}`)
        .send({ status: 'completed', syncToProfile: true })
      expect(syncRes.status).toBe(200)
      expect(syncRes.body.data.profileSynced).toBe(true)

      const updatedProfile = await StudentProfile.findOne({ userId: studentA.user.id }).lean()
      expect(updatedProfile.skills).toContain('React')
      expect(updatedProfile.skills.filter((s) => s === 'React').length).toBe(1)
      const reactNorm = updatedProfile.normalizedSkills.find((s) => s.canonicalName === 'React')
      expect(reactNorm.verified).toBe(true)

      // Reloading roadmap persists synced status & avoids creating duplicate roadmap docs
      const savedCount = await LearningRoadmap.countDocuments({
        userId: studentA.user.id,
        targetJobId: 'job_active_fe',
      })
      expect(savedCount).toBe(1)
    })
  })
})
