import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import app from '../src/app.js'
import { Skill, StudentProfile, AuditLog } from '../src/models/index.js'
import { CURATED_SKILLS_DATASET, validateSkillDataset } from '../src/db/skillsData/index.js'
import { seedSkills } from '../src/db/seedSkills.js'
import {
  refreshTaxonomyCache,
  resolveSkill,
  normalizeSkills,
  getSkillHierarchy,
  getRelatedSkills,
  calculateSkillProximity,
  searchSkills,
} from '../src/services/skillTaxonomyService.js'
import { calculateSkillMatch } from '../src/utils/skillMatcher.js'
import { connectTestDatabase, clearTestDatabase, disconnectTestDatabase } from './setup.js'
import { registerStudent, registerRecruiter, createAdminUser } from './helpers.js'

describe('Phase 2.3 — Skill Taxonomy and Normalization Suite', () => {
  beforeAll(async () => {
    await connectTestDatabase('phase23_suite')
  })

  beforeEach(async () => {
    await clearTestDatabase()
  })

  afterAll(async () => {
    await disconnectTestDatabase()
  })

  // --------------------------------------------------------------------------
  // A. Curated Dataset & Idempotent Seeding Tests
  // --------------------------------------------------------------------------
  describe('Curated 500+ Skill Dataset & Idempotent Seeder', () => {
    it('validates >= 500 distinct curated skills with zero collisions, invalid refs, or cycles', () => {
      const validation = validateSkillDataset(CURATED_SKILLS_DATASET)
      expect(validation.valid).toBe(true)
      expect(validation.errors).toEqual([])
      expect(validation.totalCount).toBeGreaterThanOrEqual(500)
    })

    it('seeds idempotently without duplicating records or overwriting admin-customized fields', async () => {
      const firstRun = await seedSkills({ silent: true })
      expect(firstRun.inserted).toBe(CURATED_SKILLS_DATASET.length)

      // Simulate an administrator customizing React and deactivating jQuery
      await Skill.findOneAndUpdate(
        { slug: 'react' },
        { $set: { learningTips: 'Admin-customized React learning guidance' } }
      )
      await Skill.findOneAndUpdate({ slug: 'jquery' }, { $set: { isActive: false } })

      // Second seed run must insert 0 duplicates and preserve admin edits
      const secondRun = await seedSkills({ silent: true })
      expect(secondRun.inserted).toBe(0)
      expect(secondRun.skipped).toBe(CURATED_SKILLS_DATASET.length)

      const totalCount = await Skill.countDocuments()
      expect(totalCount).toBe(CURATED_SKILLS_DATASET.length)

      const reactDoc = await Skill.findOne({ slug: 'react' }).lean()
      expect(reactDoc.learningTips).toBe('Admin-customized React learning guidance')

      const jqueryDoc = await Skill.findOne({ slug: 'jquery' }).lean()
      expect(jqueryDoc.isActive).toBe(false)
    })
  })

  // --------------------------------------------------------------------------
  // B. Skill Model Constraints
  // --------------------------------------------------------------------------
  describe('Skill Model Integrity', () => {
    it('enforces unique canonicalName, unique slug, controlled category, and valid learningResource URLs', async () => {
      await Skill.create({
        canonicalName: 'React',
        slug: 'react',
        category: 'Frontend Development',
        aliases: ['React.js', 'ReactJS', 'react.js'],
      })

      // Duplicate slug or canonicalName fails
      await expect(
        Skill.create({
          canonicalName: 'React',
          slug: 'react-alt',
          category: 'Frontend Development',
        })
      ).rejects.toThrow()

      await expect(
        Skill.create({
          canonicalName: 'React Duplicate',
          slug: 'react',
          category: 'Frontend Development',
        })
      ).rejects.toThrow()

      // Invalid category fails
      await expect(
        Skill.create({
          canonicalName: 'InvalidCatSkill',
          slug: 'invalid-cat-skill',
          category: 'Totally Fake Category',
        })
      ).rejects.toThrow()

      // Invalid learningResource URL fails
      await expect(
        Skill.create({
          canonicalName: 'BadUrlSkill',
          slug: 'bad-url-skill',
          category: 'Other',
          learningResources: [{ title: 'Bad', url: 'javascript:alert(1)' }],
        })
      ).rejects.toThrow()
    })
  })

  // --------------------------------------------------------------------------
  // C. Normalization, Fuzzy Matching, Hierarchy & Proximity Scoring
  // --------------------------------------------------------------------------
  describe('Normalization, Hierarchy & Proximity Scoring', () => {
    beforeEach(async () => {
      await seedSkills({ silent: true })
      await refreshTaxonomyCache()
    })

    it('resolves aliases, preserves unknown skills, handles typos conservatively, and batch-normalizes', async () => {
      const r1 = await resolveSkill('React.js')
      const r2 = await resolveSkill('ReactJS')
      const r3 = await resolveSkill('react')
      const r4 = await resolveSkill('NodeJS')
      const r5 = await resolveSkill('Node.js')

      expect(r1.canonicalName).toBe('React')
      expect(r1.matchType).toBe('alias')
      expect(r2.canonicalName).toBe('React')
      expect(r3.canonicalName).toBe('React')
      expect(r3.matchType).toBe('canonical')
      expect(r4.canonicalName).toBe('Node.js')
      expect(r5.canonicalName).toBe('Node.js')

      // Unknown skill is preserved cleanly
      const unknown = await resolveSkill('HyperQuantumDSL9000')
      expect(unknown.matched).toBe(false)
      expect(unknown.matchType).toBe('unknown')
      expect(unknown.canonicalName).toBe('HyperQuantumDSL9000')

      // Unambiguous typo resolves as fuzzy suggestion
      const typo = await resolveSkill('TypeScrpt')
      expect(typo.isFuzzySuggestion).toBe(true)
      expect(typo.canonicalName).toBe('TypeScript')

      // Batch normalization deduplicates variants while preserving provenance
      const batch = await normalizeSkills([
        { rawName: 'React.js', source: 'manual', verified: true },
        { rawName: 'ReactJS', source: 'parsed', verified: false },
        { rawName: 'NodeJS', source: 'parsed', verified: false },
        { rawName: 'CustomUnknownLib', source: 'manual', verified: true },
      ])
      expect(batch.length).toBe(3)
      const reactItem = batch.find((b) => b.canonicalName === 'React')
      expect(reactItem.verified).toBe(true)
      expect(reactItem.sources).toEqual(expect.arrayContaining(['manual', 'parsed']))
      expect(reactItem.skillId).toBeTruthy()
    })

    it('does not silently resolve ambiguous fuzzy matches', async () => {
      // Seed two very close 6-char skills so a 1-edit query ties
      await Skill.create([
        { canonicalName: 'Kaltor', slug: 'kaltor', category: 'Other' },
        { canonicalName: 'Kaltar', slug: 'kaltar', category: 'Other' },
      ])
      await refreshTaxonomyCache()

      const amb = await resolveSkill('Kalter')
      expect(amb.matched).toBe(false)
      expect(amb.matchType).toBe('ambiguous')
      expect(amb.isFuzzySuggestion).toBe(true)
      expect(amb.canonicalName).toBe('Kalter')
      expect(amb.suggestions.length).toBeGreaterThanOrEqual(2)
    })

    it('computes hierarchy and proximity scores (1.0 exact, 0.6 parent-child, 0.4 related, 0 unrelated)', async () => {
      const hierarchy = await getSkillHierarchy('next-js')
      expect(hierarchy.parent?.slug).toBe('react')
      expect(hierarchy.ancestors.map((a) => a.slug)).toEqual(['react', 'javascript'])

      const related = await getRelatedSkills('docker')
      expect(related.some((r) => r.slug === 'kubernetes')).toBe(true)

      const exact = await calculateSkillProximity('React.js', 'ReactJS')
      expect(exact.score).toBe(1.0)
      expect(exact.reason).toBe('exact_match')

      const parentChild = await calculateSkillProximity('Next.js', 'React')
      expect(parentChild.score).toBe(0.6)
      expect(parentChild.reason).toBe('parent_child')
      expect(parentChild.isIdentical).toBe(false)

      const rel = await calculateSkillProximity('Docker', 'Kubernetes')
      expect(rel.score).toBe(0.4)
      expect(rel.reason).toBe('related_skill')

      const unrelated = await calculateSkillProximity('React', 'Adobe Photoshop')
      expect(unrelated.score).toBe(0)
      expect(unrelated.reason).toBe('no_relationship')

      // skillMatcher delegates to taxonomy cleanly
      const match = calculateSkillMatch(['React.js', 'Next.js'], ['React', 'Docker'])
      expect(match.matchingSkills).toEqual(['React'])
      expect(match.missingSkills).toEqual(['Docker'])
      expect(match.suggestedImprovements[0].skill).toBe('Docker')
      expect(match.suggestedImprovements[0].estHours).toBeGreaterThan(0)
    })
  })

  // --------------------------------------------------------------------------
  // D. Public Search & Admin Taxonomy CRUD / Merge API Integration Tests
  // --------------------------------------------------------------------------
  describe('Skill Search & Admin Taxonomy APIs (MongoMemoryReplSet)', () => {
    beforeEach(async () => {
      await seedSkills({ silent: true })
      await refreshTaxonomyCache()
    })

    it('serves authenticated GET /api/skills/search with aliases, categories, limits, and excludes inactive skills', async () => {
      // Unauthenticated -> 401
      const unauth = await request(app).get('/api/skills/search?q=react')
      expect(unauth.status).toBe(401)

      const student = await registerStudent({ fullName: 'Search Student' })

      // Alias search ("k8s" -> Kubernetes)
      const aliasRes = await request(app)
        .get('/api/skills/search?q=k8s')
        .set('Authorization', `Bearer ${student.token}`)
      expect(aliasRes.status).toBe(200)
      expect(aliasRes.body.data[0].canonicalName).toBe('Kubernetes')
      expect(aliasRes.body.data[0].matchType).toBe('alias')

      // Category filter & limit enforcement
      const catRes = await request(app)
        .get('/api/skills/search?category=Databases&limit=5')
        .set('Authorization', `Bearer ${student.token}`)
      expect(catRes.status).toBe(200)
      expect(catRes.body.data.length).toBeLessThanOrEqual(5)
      expect(catRes.body.data.every((s) => s.category === 'Databases')).toBe(true)

      // Inactive skills are excluded from public search
      await Skill.findOneAndUpdate({ slug: 'jquery' }, { $set: { isActive: false } })
      await refreshTaxonomyCache()

      const inactiveRes = await request(app)
        .get('/api/skills/search?q=jquery')
        .set('Authorization', `Bearer ${student.token}`)
      expect(inactiveRes.status).toBe(200)
      expect(inactiveRes.body.data.some((s) => s.slug === 'jquery')).toBe(false)
    })

    it('enforces admin-only CRUD, rejects alias collisions/cycles, refreshes cache, and executes transactional merge preserving StudentProfile references', async () => {
      const student = await registerStudent({ fullName: 'Profile Owner' })
      const recruiter = await registerRecruiter({ fullName: 'Recruiter User' })
      const admin = await createAdminUser()

      // Non-admins blocked (403)
      const studentCreate = await request(app)
        .post('/api/admin/skills')
        .set('Authorization', `Bearer ${student.token}`)
        .send({ canonicalName: 'ZigBee', category: 'Other' })
      expect(studentCreate.status).toBe(403)

      const recruiterCreate = await request(app)
        .post('/api/admin/skills')
        .set('Authorization', `Bearer ${recruiter.token}`)
        .send({ canonicalName: 'ZigBee', category: 'Other' })
      expect(recruiterCreate.status).toBe(403)

      // Admin creates a new skill -> immediately searchable in cache
      const createRes = await request(app)
        .post('/api/admin/skills')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          canonicalName: 'React Legacy',
          slug: 'react-legacy',
          category: 'Frontend Development',
          aliases: ['OldReact'],
          parentSkillSlug: 'javascript',
          relatedSlugs: ['react'],
          demandScore: 45,
          estHours: 8,
        })
      expect(createRes.status).toBe(201)
      const createdSkill = createRes.body.data

      const searchAfterCreate = await searchSkills('OldReact')
      expect(searchAfterCreate.skills[0]?.slug).toBe('react-legacy')

      // Alias collision rejected (409)
      const collisionRes = await request(app)
        .post('/api/admin/skills')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          canonicalName: 'Some Other Lib',
          category: 'Other',
          aliases: ['React.js'],
        })
      expect(collisionRes.status).toBe(409)

      // Invalid parent rejected (400)
      const badParent = await request(app)
        .put(`/api/admin/skills/${createdSkill.id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ parentSkillSlug: 'nonexistent-parent-slug' })
      expect(badParent.status).toBe(400)

      // Cyclic hierarchy rejected (400): setting javascript's parent to react (whose parent is javascript)
      const jsDoc = await Skill.findOne({ slug: 'javascript' }).lean()
      const cycleRes = await request(app)
        .put(`/api/admin/skills/${jsDoc._id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ parentSkillSlug: 'react' })
      expect(cycleRes.status).toBe(400)
      expect(cycleRes.body.code).toBe('CYCLIC_SKILL_HIERARCHY')

      // Seed a StudentProfile referencing `react-legacy`
      await StudentProfile.findOneAndUpdate(
        { userId: student.user.id },
        {
          $set: {
            fullName: 'Profile Owner',
            email: student.email,
            skills: ['React Legacy'],
            normalizedSkills: [
              {
                id: 'ns_react_legacy',
                skillId: createdSkill.id,
                slug: 'react-legacy',
                rawName: 'OldReact',
                canonicalName: 'React Legacy',
                category: 'Frontend Development',
                source: 'manual',
                sources: ['manual'],
                verified: true,
              },
            ],
          },
        },
        { upsert: true }
      )

      // Admin merges `react-legacy` into `react`
      const reactDoc = await Skill.findOne({ slug: 'react' }).lean()
      const mergeRes = await request(app)
        .post('/api/admin/skills/merge')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          sourceSkillId: createdSkill.id,
          targetSkillId: String(reactDoc._id),
        })
      expect(mergeRes.status).toBe(200)
      expect(mergeRes.body.data.target.aliases).toEqual(
        expect.arrayContaining(['React Legacy', 'OldReact'])
      )
      expect(mergeRes.body.data.deactivatedSource.isActive).toBe(false)
      expect(mergeRes.body.data.updatedProfilesCount).toBe(1)

      // Historical StudentProfile reference was migrated to React (not deleted!)
      const updatedProf = await StudentProfile.findOne({ userId: student.user.id }).lean()
      expect(updatedProf.skills).toContain('React')
      expect(updatedProf.normalizedSkills[0].slug).toBe('react')
      expect(updatedProf.normalizedSkills[0].verified).toBe(true)

      // Cache updated immediately: searching OldReact now resolves to React
      const afterMerge = await resolveSkill('OldReact')
      expect(afterMerge.canonicalName).toBe('React')

      // Audit log recorded
      const audit = await AuditLog.findOne({ action: 'SKILL_MERGED' }).lean()
      expect(audit).toBeTruthy()
    })
  })
})
