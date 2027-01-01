import mongoose from 'mongoose'
import { Job } from '../models/Job.js'
import { StudentProfile } from '../models/StudentProfile.js'
import { LearningRoadmap, ROADMAP_SKILL_STATUSES } from '../models/LearningRoadmap.js'
import { generateSkillSlug } from '../models/Skill.js'
import {
  initializeTaxonomyCache,
  resolveSkillSync,
  getSkillHierarchySync,
  normalizeSkillName,
} from './skillTaxonomyService.js'
import { studentStore } from '../db/studentStore.js'
import { invalidateStudentRecommendationCache } from './recommendationService.js'
import { scheduleStudentEmbeddingRefresh } from './embeddingService.js'
import { AppError } from '../utils/AppError.js'

/**
 * Configurable Skill Gap Priority & Role-Analysis Weights:
 * - Job-level priority score: mandatory (55) vs preferred (25) + taxonomy demand (0–35) + prerequisite boost (+10)
 * - Role-level priority score: mandatory ratio (0–40) + actual job-market demand frequency (0–50) + prerequisite boost (+10)
 * - High >= 70, Medium 40–69, Low < 40
 */
export const SKILL_GAP_CONFIG = Object.freeze({
  defaultTopNJobs: 20,
  maxTopNJobs: 50,
  maxRoadmapSkills: 18,
  priorityThresholds: {
    high: 70,
    medium: 40,
  },
  weights: {
    jobMandatoryBase: 55,
    jobPreferredBase: 25,
    roleMandatoryWeight: 40,
    roleDemandWeight: 0.5,
    prerequisiteBonus: 10,
  },
})

export const SUPPORTED_TARGET_ROLES = [
  {
    name: 'Frontend Developer',
    keywords: ['frontend', 'front-end', 'react', 'vue', 'angular', 'ui developer', 'web developer'],
    categories: ['Frontend Development'],
  },
  {
    name: 'Backend Developer',
    keywords: ['backend', 'back-end', 'node', 'api', 'server', 'django', 'spring', 'microservices'],
    categories: ['Backend Development', 'Databases'],
  },
  {
    name: 'Full Stack Developer',
    keywords: ['full stack', 'full-stack', 'fullstack', 'mern', 'mean', 'software engineer'],
    categories: ['Full Stack Development', 'Frontend Development', 'Backend Development'],
  },
  {
    name: 'Data Scientist',
    keywords: ['data scientist', 'data analyst', 'analytics', 'bi', 'data engineer', 'statistics'],
    categories: ['Data Science', 'Business and Analytics'],
  },
  {
    name: 'Machine Learning Engineer',
    keywords: ['machine learning', 'ml engineer', 'ai engineer', 'deep learning', 'nlp', 'llm'],
    categories: ['Machine Learning', 'Artificial Intelligence'],
  },
  {
    name: 'DevOps Engineer',
    keywords: ['devops', 'sre', 'cloud', 'kubernetes', 'infrastructure', 'platform engineer'],
    categories: ['DevOps', 'Cloud Computing'],
  },
  {
    name: 'Mobile Developer',
    keywords: ['mobile', 'android', 'ios', 'react native', 'flutter'],
    categories: ['Mobile Development'],
  },
  {
    name: 'UI/UX Designer',
    keywords: ['ui/ux', 'product designer', 'ux designer', 'ui designer', 'figma'],
    categories: ['UI/UX Design'],
  },
  {
    name: 'Product Manager',
    keywords: ['product manager', 'product owner', 'apm', 'product management'],
    categories: ['Product Management'],
  },
  {
    name: 'Cybersecurity Engineer',
    keywords: ['security', 'cybersecurity', 'appsec', 'infosec', 'penetration'],
    categories: ['Cybersecurity'],
  },
  {
    name: 'QA Automation Engineer',
    keywords: ['qa', 'quality assurance', 'sdet', 'test automation', 'testing'],
    categories: ['Testing and QA'],
  },
]

/**
 * Supplemental foundational prerequisite edges beyond direct `parentSkillSlug`
 * (strictly grounded in established technology dependencies, never fabricated).
 */
const FOUNDATIONAL_PREREQUISITE_EDGES = {
  kubernetes: ['docker'],
  'machine-learning': ['python'],
  'deep-learning': ['machine-learning'],
  'natural-language-processing': ['machine-learning'],
  'computer-vision': ['machine-learning'],
  'large-language-models': ['deep-learning'],
  'next-js': ['react'],
  react: ['javascript'],
  'vue-js': ['javascript'],
  angular: ['typescript'],
  'express-js': ['node-js'],
  nestjs: ['node-js', 'typescript'],
  'node-js': ['javascript'],
  django: ['python'],
  fastapi: ['python'],
  'spring-boot': ['java'],
  postgresql: ['sql'],
  mysql: ['sql'],
}

/**
 * Curated progressive milestone templates (zero fabricated external URLs).
 */
const CURATED_MILESTONES = {
  javascript: [
    { title: 'Core Syntax, Types & Control Flow', description: 'Master variables, functions, scope, closures, and array/object methods.', ratio: 0.25 },
    { title: 'Asynchronous JavaScript & Event Loop', description: 'Practice Promises, async/await, fetch API error handling, and microtask queues.', ratio: 0.25 },
    { title: 'ES Modules, DOM & Modern Tooling', description: 'Structure modular code, handle browser events, and debug with DevTools.', ratio: 0.25 },
    { title: 'Build a Practical Interactive App', description: 'Deliver a self-contained project consuming a public REST API with clean error states.', ratio: 0.25 },
  ],
  react: [
    { title: 'Components, JSX & Props', description: 'Build composable functional components and pass typed props cleanly.', ratio: 0.2 },
    { title: 'State & Event Handling', description: 'Manage local UI state, controlled forms, and conditional rendering.', ratio: 0.2 },
    { title: 'Hooks & Lifecycle Concepts', description: 'Use useEffect, useMemo, useCallback, and custom hooks without stale closures.', ratio: 0.2 },
    { title: 'API Integration, Routing & Architecture', description: 'Connect REST APIs with loading/error states and nested client-side routes.', ratio: 0.2 },
    { title: 'Build a Practical React Project', description: 'Ship a responsive multi-view React app with automated component tests.', ratio: 0.2 },
  ],
  'next-js': [
    { title: 'App Router & File-Based Routing', description: 'Configure layouts, dynamic segments, and loading/error boundaries.', ratio: 0.25 },
    { title: 'Server vs. Client Components', description: 'Understand SSR, streaming, and keeping client bundles lean.', ratio: 0.25 },
    { title: 'Data Fetching, Caching & Route Handlers', description: 'Implement server actions, revalidation, and authenticated API routes.', ratio: 0.25 },
    { title: 'Production Build & Deployment Project', description: 'Deploy a full-stack Next.js application with SEO metadata and clean Core Web Vitals.', ratio: 0.25 },
  ],
  typescript: [
    { title: 'Core Types, Interfaces & Type Narrowing', description: 'Annotate functions, union types, literal types, and strict null checks.', ratio: 0.3 },
    { title: 'Generics & Utility Types', description: 'Build reusable generic helpers with Pick, Omit, Partial, and Record.', ratio: 0.35 },
    { title: 'Migrate a Real Module to Strict TypeScript', description: 'Refactor an existing JS module with zero `any` types and full compiler checks.', ratio: 0.35 },
  ],
  'node-js': [
    { title: 'Runtime, Modules & File/Stream I/O', description: 'Understand the event loop, ESM modules, Buffers, and async streams.', ratio: 0.25 },
    { title: 'HTTP Servers, Middleware & Auth', description: 'Build structured REST endpoints with validation, error handling, and JWT auth.', ratio: 0.35 },
    { title: 'Database Persistence & Production Hardening', description: 'Integrate MongoDB/SQL with connection pooling, logging, and automated API tests.', ratio: 0.4 },
  ],
  docker: [
    { title: 'Images, Containers & Dockerfiles', description: 'Write clean multi-stage Dockerfiles running as non-root users.', ratio: 0.35 },
    { title: 'Volumes, Networking & Docker Compose', description: 'Orchestrate multi-container local stacks (API + database) cleanly.', ratio: 0.35 },
    { title: 'Containerize a Full-Stack Application', description: 'Package, health-check, and verify a production-ready container image.', ratio: 0.3 },
  ],
  kubernetes: [
    { title: 'Cluster Architecture, Pods & Deployments', description: 'Understand control plane components, ReplicaSets, and rolling updates.', ratio: 0.25 },
    { title: 'Services, Ingress & Config/Secrets', description: 'Expose workloads safely and inject environment configuration.', ratio: 0.25 },
    { title: 'Health Probes, Autoscaling & Debugging', description: 'Configure liveness/readiness probes, HPA, and inspect pod logs/events.', ratio: 0.25 },
    { title: 'Deploy a Multi-Service App to a Local Cluster', description: 'Write declarative manifests and verify zero-downtime rollouts locally.', ratio: 0.25 },
  ],
  python: [
    { title: 'Core Syntax, Data Structures & Virtual Environments', description: 'Master lists, dicts, comprehensions, venv, and typing annotations.', ratio: 0.3 },
    { title: 'Modules, Error Handling & File/API Workflows', description: 'Structure clean packages, write unit tests with pytest, and handle JSON/HTTP.', ratio: 0.35 },
    { title: 'Build a Practical Python Project', description: 'Create a CLI tool, API service, or data analysis script with automated tests.', ratio: 0.35 },
  ],
  'machine-learning': [
    { title: 'Data Preprocessing & Train/Validation Splits', description: 'Prevent data leakage with clean feature scaling, encoding, and cross-validation.', ratio: 0.25 },
    { title: 'Supervised Models & Evaluation Metrics', description: 'Train linear, tree-based, and ensemble models; evaluate precision, recall, F1, and ROC-AUC.', ratio: 0.35 },
    { title: 'End-to-End ML Pipeline Project', description: 'Build a reproducible scikit-learn pipeline with error analysis and feature importance.', ratio: 0.4 },
  ],
  'deep-learning': [
    { title: 'Neural Networks & Backpropagation Fundamentals', description: 'Understand layers, activations, loss functions, and gradient descent optimization.', ratio: 0.3 },
    { title: 'CNNs, Sequence Models & Attention', description: 'Train models with regularization, batch norm, and learning-rate schedules.', ratio: 0.35 },
    { title: 'Train & Evaluate a Deep Learning Model', description: 'Implement and benchmark a model in PyTorch or TensorFlow on a real dataset.', ratio: 0.35 },
  ],
}

/**
 * Generate progressive, hour-balanced milestones for any skill (zero fabricated external URLs).
 */
export function generateMilestonesForSkill(skillSlug, canonicalName, estHours = 12, learningTips = '') {
  const safeHours = Math.max(2, Math.round(Number(estHours) || 10))
  const template = CURATED_MILESTONES[skillSlug] || [
    {
      title: `${canonicalName} Foundations & Mental Models`,
      description: `Learn the core concepts, terminology, and setup workflow for ${canonicalName}.`,
      ratio: 0.25,
    },
    {
      title: `Hands-On ${canonicalName} Core Practice`,
      description:
        learningTips ||
        `Work through focused exercises covering common patterns and edge cases in ${canonicalName}.`,
      ratio: 0.3,
    },
    {
      title: `Testing, Debugging & Production Best Practices`,
      description: `Practice error handling, performance awareness, and maintainable patterns in ${canonicalName}.`,
      ratio: 0.2,
    },
    {
      title: `Build a Portfolio Mini-Project with ${canonicalName}`,
      description: `Apply ${canonicalName} in a small, verifiable project you can showcase to recruiters.`,
      ratio: 0.25,
    },
  ]

  let remaining = safeHours
  return template.map((step, idx) => {
    const isLast = idx === template.length - 1
    const hours = isLast ? Math.max(1, remaining) : Math.max(1, Math.round(safeHours * step.ratio))
    remaining = Math.max(0, remaining - hours)
    return {
      title: step.title,
      description: step.description,
      estimatedHours: hours,
      order: idx + 1,
      status: 'pending',
    }
  })
}

/**
 * Extract ONLY verified student skill slugs from StudentProfile.
 * Unverified resume-extracted skills are intentionally NOT treated as verified skills.
 */
export function getVerifiedStudentSkillSlugs(profile = {}) {
  const verifiedSet = new Set()
  const verifiedNames = new Map()

  const normalized = Array.isArray(profile?.normalizedSkills) ? profile.normalizedSkills : []
  if (normalized.length > 0) {
    for (const sk of normalized) {
      if (!sk?.verified) continue // Never treat unverified parsed skills as verified
      const name = String(sk.canonicalName || sk.rawName || '').trim()
      if (!name) continue
      const resolved = resolveSkillSync(name, { allowFuzzy: false })
      const slug = resolved.skill ? resolved.skill.slug : sk.slug || generateSkillSlug(name)
      if (slug) {
        verifiedSet.add(slug)
        verifiedNames.set(slug, resolved.skill ? resolved.skill.canonicalName : name)
      }
    }
    return { verifiedSet, verifiedNames }
  }

  // Legacy fallback for profiles created before Phase 2.2 normalizedSkills existed
  for (const raw of profile?.skills || []) {
    const name = String(raw || '').trim()
    if (!name) continue
    const resolved = resolveSkillSync(name, { allowFuzzy: false })
    const slug = resolved.skill ? resolved.skill.slug : generateSkillSlug(name)
    if (slug) {
      verifiedSet.add(slug)
      verifiedNames.set(slug, resolved.skill ? resolved.skill.canonicalName : name)
    }
  }

  return { verifiedSet, verifiedNames }
}

function resolveCanonicalDescriptor(rawSkill) {
  const trimmed = String(rawSkill || '').trim()
  if (!trimmed) return null
  const resolved = resolveSkillSync(trimmed, { allowFuzzy: false })
  if (resolved.skill) {
    return {
      slug: resolved.skill.slug,
      canonicalName: resolved.skill.canonicalName,
      category: resolved.skill.category || 'Other',
      estHours: resolved.skill.estHours || 12,
      demandScore: resolved.skill.demandScore ?? 60,
      learningTips: resolved.skill.learningTips || '',
      taxonomySkill: resolved.skill,
    }
  }
  const slug = generateSkillSlug(trimmed) || normalizeSkillName(trimmed).replace(/\s+/g, '-')
  return {
    slug,
    canonicalName: trimmed,
    category: 'Other',
    estHours: 10,
    demandScore: 50,
    learningTips: '',
    taxonomySkill: null,
  }
}

/**
 * Deterministic priority calculation from mandatory/preferred status, market demand, and prerequisite flag.
 */
export function calculateSkillPriority({
  mode = 'job',
  isMandatory = true,
  isPrerequisite = false,
  demandFrequency = null,
  taxonomyDemandScore = 60,
}) {
  const w = SKILL_GAP_CONFIG.weights
  let score = 0

  if (mode === 'role' && typeof demandFrequency === 'number') {
    score =
      (isMandatory ? w.roleMandatoryWeight : 18) +
      demandFrequency * w.roleDemandWeight +
      (isPrerequisite ? w.prerequisiteBonus : 0)
  } else {
    score =
      (isMandatory ? w.jobMandatoryBase : w.jobPreferredBase) +
      (taxonomyDemandScore / 100) * 35 +
      (isPrerequisite ? w.prerequisiteBonus : 0)
  }

  const bounded = Math.max(0, Math.min(100, Math.round(score)))
  let priority = 'Low'
  if (bounded >= SKILL_GAP_CONFIG.priorityThresholds.high) {
    priority = 'High'
  } else if (bounded >= SKILL_GAP_CONFIG.priorityThresholds.medium) {
    priority = 'Medium'
  }

  return { priority, priorityScore: bounded }
}

/**
 * Collect direct prerequisites for a skill slug from Skill Taxonomy (`parentSkillSlug`)
 * and verified foundational edges, excluding any skill the student already owns.
 */
function getDirectPrerequisites(slug, customPrereqGraph = null) {
  if (customPrereqGraph && customPrereqGraph[slug]) {
    return Array.from(new Set(customPrereqGraph[slug]))
  }

  const prereqs = new Set()
  const hierarchy = getSkillHierarchySync(slug)
  if (hierarchy?.parent?.slug && hierarchy.parent.slug !== slug) {
    prereqs.add(hierarchy.parent.slug)
  }
  const extra = FOUNDATIONAL_PREREQUISITE_EDGES[slug] || []
  for (const p of extra) {
    if (p && p !== slug) prereqs.add(p)
  }
  return Array.from(prereqs)
}

/**
 * Expand missing prerequisites (skipping already-verified student skills) and
 * perform deterministic topological sort (Kahn's algorithm) with cycle detection.
 */
export function orderSkillsTopologically(
  missingItems = [],
  verifiedSkillSlugs = new Set(),
  { customPrereqGraph = null } = {}
) {
  const nodeMap = new Map()
  for (const item of missingItems) {
    if (!item?.skillSlug || verifiedSkillSlugs.has(item.skillSlug)) continue
    if (!nodeMap.has(item.skillSlug)) {
      nodeMap.set(item.skillSlug, { ...item, prerequisites: [] })
    }
  }

  // BFS expansion to pull in missing prerequisites of missing skills
  const queue = Array.from(nodeMap.keys())
  const visitedExpand = new Set(queue)
  const unresolvedDependencies = []

  while (queue.length > 0) {
    const slug = queue.shift()
    const directPrereqs = getDirectPrerequisites(slug, customPrereqGraph)

    for (const prereqSlug of directPrereqs) {
      if (verifiedSkillSlugs.has(prereqSlug)) continue // Student already owns prerequisite!

      if (!nodeMap.has(prereqSlug)) {
        const resolved = resolveSkillSync(prereqSlug, { allowFuzzy: false })
        if (!resolved.skill && !customPrereqGraph) {
          unresolvedDependencies.push(`${slug} -> ${prereqSlug} (not in taxonomy)`)
          continue
        }
        const desc = resolved.skill
          ? {
              canonicalName: resolved.skill.canonicalName,
              category: resolved.skill.category,
              estHours: resolved.skill.estHours || 12,
              demandScore: resolved.skill.demandScore ?? 70,
              learningTips: resolved.skill.learningTips || '',
            }
          : {
              canonicalName: prereqSlug,
              category: 'Other',
              estHours: 10,
              demandScore: 65,
              learningTips: '',
            }

        const { priority, priorityScore } = calculateSkillPriority({
          mode: 'job',
          isMandatory: true,
          isPrerequisite: true,
          taxonomyDemandScore: desc.demandScore,
        })

        nodeMap.set(prereqSlug, {
          skillSlug: prereqSlug,
          canonicalName: desc.canonicalName,
          category: desc.category,
          priority,
          priorityScore,
          isMandatory: true,
          isPrerequisite: true,
          demandFrequency: null,
          jobsRequiringCount: 0,
          estHours: desc.estHours,
          learningTips: desc.learningTips,
          status: 'pending',
          syncedToProfile: false,
          prerequisites: [],
        })
      }

      if (!visitedExpand.has(prereqSlug)) {
        visitedExpand.add(prereqSlug)
        queue.push(prereqSlug)
      }
    }
  }

  // Build DAG adjacency list (prereq -> dependents) & in-degrees
  const inDegree = new Map()
  const dependents = new Map()
  for (const slug of nodeMap.keys()) {
    inDegree.set(slug, 0)
    dependents.set(slug, [])
  }

  for (const [slug, node] of nodeMap.entries()) {
    const directPrereqs = getDirectPrerequisites(slug, customPrereqGraph).filter(
      (p) => nodeMap.has(p) && p !== slug
    )
    node.prerequisites = directPrereqs
    for (const p of directPrereqs) {
      dependents.get(p).push(slug)
      inDegree.set(slug, inDegree.get(slug) + 1)
    }
  }

  // Kahn's topological sort prioritizing higher-priority ready nodes deterministically
  const ready = Array.from(nodeMap.keys()).filter((s) => inDegree.get(s) === 0)
  const sortReady = () => {
    ready.sort((a, b) => {
      const na = nodeMap.get(a)
      const nb = nodeMap.get(b)
      return (
        (nb.priorityScore || 0) - (na.priorityScore || 0) ||
        na.canonicalName.localeCompare(nb.canonicalName)
      )
    })
  }

  const ordered = []
  while (ready.length > 0) {
    sortReady()
    const current = ready.shift()
    ordered.push(nodeMap.get(current))

    for (const dep of dependents.get(current) || []) {
      const nextDeg = inDegree.get(dep) - 1
      inDegree.set(dep, nextDeg)
      if (nextDeg === 0) {
        ready.push(dep)
      }
    }
  }

  // Cycle detection: any remaining nodes participate in a cycle — append deterministically and flag!
  if (ordered.length < nodeMap.size) {
    const orderedSet = new Set(ordered.map((n) => n.skillSlug))
    const cyclicNodes = Array.from(nodeMap.values())
      .filter((n) => !orderedSet.has(n.skillSlug))
      .sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0) || a.canonicalName.localeCompare(b.canonicalName))

    for (const node of cyclicNodes) {
      unresolvedDependencies.push(`Cyclic prerequisite detected involving "${node.skillSlug}"`)
      ordered.push(node)
    }
  }

  return {
    orderedSkills: ordered,
    unresolvedDependencies: Array.from(new Set(unresolvedDependencies)),
  }
}

function isJobExpired(job) {
  if (!job?.closesOn) return false
  const parsed = new Date(job.closesOn)
  return !Number.isNaN(parsed.getTime()) && parsed.getTime() < Date.now()
}

/**
 * Pure job-level gap analysis against a single active job.
 */
export function computeJobSkillGap(profile, job) {
  const { verifiedSet } = getVerifiedStudentSkillSlugs(profile)

  const seenMandatory = new Map()
  for (const raw of job.skills || []) {
    const desc = resolveCanonicalDescriptor(raw)
    if (desc && !seenMandatory.has(desc.slug)) {
      seenMandatory.set(desc.slug, desc)
    }
  }

  const seenPreferred = new Map()
  for (const raw of job.preferredSkills || []) {
    const desc = resolveCanonicalDescriptor(raw)
    if (desc && !seenMandatory.has(desc.slug) && !seenPreferred.has(desc.slug)) {
      seenPreferred.set(desc.slug, desc)
    }
  }

  const matchedMandatory = []
  const missingMandatory = []
  const matchedPreferred = []
  const missingPreferred = []
  const missingCandidates = []

  for (const [slug, desc] of seenMandatory.entries()) {
    if (verifiedSet.has(slug)) {
      matchedMandatory.push(desc.canonicalName)
    } else {
      missingMandatory.push(desc.canonicalName)
      const { priority, priorityScore } = calculateSkillPriority({
        mode: 'job',
        isMandatory: true,
        taxonomyDemandScore: desc.demandScore,
      })
      missingCandidates.push({
        skillSlug: slug,
        canonicalName: desc.canonicalName,
        category: desc.category,
        priority,
        priorityScore,
        isMandatory: true,
        isPrerequisite: false,
        demandFrequency: null,
        jobsRequiringCount: 1,
        estHours: desc.estHours,
        learningTips: desc.learningTips,
        status: 'pending',
        syncedToProfile: false,
      })
    }
  }

  for (const [slug, desc] of seenPreferred.entries()) {
    if (verifiedSet.has(slug)) {
      matchedPreferred.push(desc.canonicalName)
    } else {
      missingPreferred.push(desc.canonicalName)
      const { priority, priorityScore } = calculateSkillPriority({
        mode: 'job',
        isMandatory: false,
        taxonomyDemandScore: desc.demandScore,
      })
      missingCandidates.push({
        skillSlug: slug,
        canonicalName: desc.canonicalName,
        category: desc.category,
        priority,
        priorityScore,
        isMandatory: false,
        isPrerequisite: false,
        demandFrequency: null,
        jobsRequiringCount: 1,
        estHours: desc.estHours,
        learningTips: desc.learningTips,
        status: 'pending',
        syncedToProfile: false,
      })
    }
  }

  const totalSkills = seenMandatory.size + seenPreferred.size
  const matchedCount = matchedMandatory.length + matchedPreferred.length
  const coveragePercent = totalSkills > 0 ? Math.round((matchedCount / totalSkills) * 100) : 100

  const { orderedSkills, unresolvedDependencies } = orderSkillsTopologically(
    missingCandidates,
    verifiedSet
  )

  const roadmapSkills = orderedSkills.slice(0, SKILL_GAP_CONFIG.maxRoadmapSkills).map((item) => ({
    ...item,
    milestones: generateMilestonesForSkill(
      item.skillSlug,
      item.canonicalName,
      item.estHours,
      item.learningTips
    ),
  }))

  const totalEstimatedHours = roadmapSkills.reduce((sum, sk) => sum + (sk.estHours || 0), 0)

  return {
    mode: 'job',
    targetJobId: job.id,
    targetJobTitle: `${job.title}${job.company ? ` at ${job.company}` : ''}`,
    targetRole: null,
    jobsAnalyzedCount: 1,
    coveragePercent,
    matchedMandatorySkills: matchedMandatory,
    missingMandatorySkills: missingMandatory,
    matchedPreferredSkills: matchedPreferred,
    missingPreferredSkills: missingPreferred,
    totalEstimatedHours,
    unresolvedDependencies,
    missingSkills: roadmapSkills,
  }
}

/**
 * Pure role-level gap analysis across a set of relevant active jobs (real DB demand frequencies).
 */
export function computeRoleSkillGap(profile, roleName, relevantJobs = []) {
  const { verifiedSet } = getVerifiedStudentSkillSlugs(profile)
  const totalJobs = relevantJobs.length

  if (totalJobs === 0) {
    return {
      mode: 'role',
      targetJobId: null,
      targetJobTitle: null,
      targetRole: roleName,
      jobsAnalyzedCount: 0,
      coveragePercent: 0,
      matchedMandatorySkills: [],
      missingMandatorySkills: [],
      matchedPreferredSkills: [],
      missingPreferredSkills: [],
      totalEstimatedHours: 0,
      unresolvedDependencies: [],
      missingSkills: [],
    }
  }

  // Aggregate real mandatory & preferred counts per canonical skill across relevant jobs
  const skillStats = new Map()
  for (const job of relevantJobs) {
    const jobMandatorySlugs = new Set()
    for (const raw of job.skills || []) {
      const desc = resolveCanonicalDescriptor(raw)
      if (!desc || jobMandatorySlugs.has(desc.slug)) continue
      jobMandatorySlugs.add(desc.slug)
      const prev = skillStats.get(desc.slug) || {
        desc,
        mandatoryCount: 0,
        preferredCount: 0,
        totalJobCount: 0,
      }
      prev.mandatoryCount += 1
      prev.totalJobCount += 1
      skillStats.set(desc.slug, prev)
    }

    const jobPreferredSlugs = new Set()
    for (const raw of job.preferredSkills || []) {
      const desc = resolveCanonicalDescriptor(raw)
      if (!desc || jobMandatorySlugs.has(desc.slug) || jobPreferredSlugs.has(desc.slug)) continue
      jobPreferredSlugs.add(desc.slug)
      const prev = skillStats.get(desc.slug) || {
        desc,
        mandatoryCount: 0,
        preferredCount: 0,
        totalJobCount: 0,
      }
      prev.preferredCount += 1
      prev.totalJobCount += 1
      skillStats.set(desc.slug, prev)
    }
  }

  const matchedMandatory = []
  const missingMandatory = []
  const matchedPreferred = []
  const missingPreferred = []
  const missingCandidates = []

  const rankedAll = Array.from(skillStats.entries()).sort(
    (a, b) => b[1].totalJobCount - a[1].totalJobCount || a[1].desc.canonicalName.localeCompare(b[1].desc.canonicalName)
  )

  for (const [slug, stat] of rankedAll) {
    const isMandatory = stat.mandatoryCount >= stat.preferredCount && stat.mandatoryCount > 0
    const demandFrequency = Math.round((stat.totalJobCount / totalJobs) * 100)

    if (verifiedSet.has(slug)) {
      if (isMandatory) matchedMandatory.push(stat.desc.canonicalName)
      else matchedPreferred.push(stat.desc.canonicalName)
    } else {
      if (isMandatory) missingMandatory.push(stat.desc.canonicalName)
      else missingPreferred.push(stat.desc.canonicalName)

      const { priority, priorityScore } = calculateSkillPriority({
        mode: 'role',
        isMandatory,
        demandFrequency,
        taxonomyDemandScore: stat.desc.demandScore,
      })

      missingCandidates.push({
        skillSlug: slug,
        canonicalName: stat.desc.canonicalName,
        category: stat.desc.category,
        priority,
        priorityScore,
        isMandatory,
        isPrerequisite: false,
        demandFrequency,
        jobsRequiringCount: stat.totalJobCount,
        estHours: stat.desc.estHours,
        learningTips: stat.desc.learningTips,
        status: 'pending',
        syncedToProfile: false,
      })
    }
  }

  const totalUnique = rankedAll.length
  const matchedCount = matchedMandatory.length + matchedPreferred.length
  const coveragePercent = totalUnique > 0 ? Math.round((matchedCount / totalUnique) * 100) : 100

  const { orderedSkills, unresolvedDependencies } = orderSkillsTopologically(
    missingCandidates.slice(0, SKILL_GAP_CONFIG.maxRoadmapSkills),
    verifiedSet
  )

  const roadmapSkills = orderedSkills.slice(0, SKILL_GAP_CONFIG.maxRoadmapSkills).map((item) => ({
    ...item,
    milestones: generateMilestonesForSkill(
      item.skillSlug,
      item.canonicalName,
      item.estHours,
      item.learningTips
    ),
  }))

  const totalEstimatedHours = roadmapSkills.reduce((sum, sk) => sum + (sk.estHours || 0), 0)

  return {
    mode: 'role',
    targetJobId: null,
    targetJobTitle: null,
    targetRole: roleName,
    jobsAnalyzedCount: totalJobs,
    coveragePercent,
    matchedMandatorySkills: matchedMandatory,
    missingMandatorySkills: missingMandatory,
    matchedPreferredSkills: matchedPreferred,
    missingPreferredSkills: missingPreferred,
    totalEstimatedHours,
    unresolvedDependencies,
    missingSkills: roadmapSkills,
  }
}

/**
 * Query active jobs relevant to a target role/domain (capped at topN).
 */
async function findRelevantActiveJobsForRole(roleName, topN = SKILL_GAP_CONFIG.defaultTopNJobs) {
  const safeLimit = Math.min(SKILL_GAP_CONFIG.maxTopNJobs, Math.max(1, Number(topN) || SKILL_GAP_CONFIG.defaultTopNJobs))
  const preset = SUPPORTED_TARGET_ROLES.find(
    (r) => r.name.toLowerCase() === roleName.trim().toLowerCase()
  )

  const keywords = preset
    ? preset.keywords
    : roleName
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 2)

  const escapedRegexes = keywords.map(
    (kw) => new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  )

  const docs = await Job.find({
    status: 'Active',
    isArchived: { $ne: true },
    deletedAt: null,
    $or: [
      { title: { $in: escapedRegexes } },
      { description: { $in: escapedRegexes } },
      { skills: { $in: escapedRegexes } },
    ],
  })
    .select('id title company skills preferredSkills description status closesOn createdAt')
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean()

  return docs.filter((j) => !isJobExpired(j))
}

/**
 * Generate (or refresh while preserving progress) and persist a LearningRoadmap for a student.
 */
export async function generateSkillGapRoadmap(userId, { jobId = null, role = null, topN = SKILL_GAP_CONFIG.defaultTopNJobs } = {}) {
  await initializeTaxonomyCache()

  const cleanJobId = jobId ? String(jobId).trim() : null
  const cleanRole = role ? String(role).trim() : null

  if (!cleanJobId && !cleanRole) {
    throw new AppError(
      'Specify either jobId (for job-level analysis) or role (for role-level analysis).',
      400,
      'VALIDATION_ERROR'
    )
  }

  const profile = await StudentProfile.findOne({ userId }).lean()
  let analysis

  if (cleanJobId) {
    const job = await Job.findOne({ id: cleanJobId })
      .select('id title company skills preferredSkills status isArchived deletedAt closesOn')
      .lean()

    if (!job) {
      throw new AppError(`Job with ID '${cleanJobId}' not found.`, 404, 'JOB_NOT_FOUND')
    }
    if (job.status !== 'Active' || job.isArchived || job.deletedAt || isJobExpired(job)) {
      throw new AppError(
        'Cannot generate a skill gap roadmap for an inactive, archived, or expired job.',
        400,
        'JOB_NOT_ACTIVE'
      )
    }

    analysis = computeJobSkillGap(profile || {}, job)
  } else {
    if (cleanRole.length < 2 || cleanRole.length > 80) {
      throw new AppError('Target role must be between 2 and 80 characters.', 400, 'VALIDATION_ERROR')
    }
    const relevantJobs = await findRelevantActiveJobsForRole(cleanRole, topN)
    analysis = computeRoleSkillGap(profile || {}, cleanRole, relevantJobs)
  }

  // Reuse existing roadmap for the same target and preserve existing skill progress
  const existingFilter = cleanJobId
    ? { userId, mode: 'job', targetJobId: cleanJobId }
    : { userId, mode: 'role', targetRole: cleanRole }

  const existing = await LearningRoadmap.findOne(existingFilter)
  if (existing) {
    const prevBySlug = new Map(existing.missingSkills.map((sk) => [sk.skillSlug, sk]))
    analysis.missingSkills = analysis.missingSkills.map((item) => {
      const prev = prevBySlug.get(item.skillSlug)
      if (!prev) return item
      return {
        ...item,
        status: prev.status,
        syncedToProfile: prev.syncedToProfile,
        milestones: item.milestones.map((m, idx) => ({
          ...m,
          status:
            prev.status === 'completed'
              ? 'completed'
              : prev.milestones?.[idx]?.status || m.status,
        })),
      }
    })

    Object.assign(existing, analysis)
    await existing.save()
    return existing.toJSON()
  }

  const created = await LearningRoadmap.create({
    userId,
    ...analysis,
  })
  return created.toJSON()
}

/**
 * Update a skill's learning status on an owned roadmap, and optionally synchronize a
 * completed skill to the student's verified profile.
 */
export async function updateRoadmapSkillProgress({
  userId,
  roadmapId,
  skillSlug,
  status,
  syncToProfile = false,
}) {
  await initializeTaxonomyCache()

  if (!mongoose.Types.ObjectId.isValid(roadmapId)) {
    throw new AppError('Invalid roadmapId.', 400, 'VALIDATION_ERROR')
  }

  if (status && !ROADMAP_SKILL_STATUSES.includes(status)) {
    throw new AppError(
      'Invalid status. Allowed values: pending, in_progress, completed.',
      400,
      'VALIDATION_ERROR'
    )
  }

  const roadmap = await LearningRoadmap.findById(roadmapId)
  if (!roadmap) {
    throw new AppError('Learning roadmap not found.', 404, 'ROADMAP_NOT_FOUND')
  }

  // Strict ownership check (prevent IDOR)
  if (String(roadmap.userId) !== String(userId)) {
    throw new AppError('You are not authorized to modify this learning roadmap.', 403, 'FORBIDDEN')
  }

  const targetSlug = String(skillSlug || '').trim().toLowerCase()
  const skillItem = roadmap.missingSkills.find((s) => s.skillSlug === targetSlug)
  if (!skillItem) {
    throw new AppError(
      `Skill '${targetSlug}' does not exist in this learning roadmap.`,
      404,
      'ROADMAP_SKILL_NOT_FOUND'
    )
  }

  if (status) {
    skillItem.status = status
    // Keep milestone statuses consistent with skill status
    if (status === 'completed') {
      skillItem.milestones.forEach((m) => {
        m.status = 'completed'
      })
    } else if (status === 'pending') {
      skillItem.milestones.forEach((m) => {
        m.status = 'pending'
      })
    } else if (status === 'in_progress' && skillItem.milestones.length > 0) {
      if (skillItem.milestones.every((m) => m.status === 'pending')) {
        skillItem.milestones[0].status = 'in_progress'
      }
    }
  }

  let profileSynced = false
  let updatedProfile = null

  if (syncToProfile) {
    if (skillItem.status !== 'completed') {
      throw new AppError(
        'Only completed skills can be synchronized to your profile.',
        400,
        'SKILL_NOT_COMPLETED'
      )
    }

    // Resolve canonical skill server-side via Skill Taxonomy (never trust arbitrary client skill objects)
    const resolved = resolveSkillSync(skillItem.canonicalName || skillItem.skillSlug, {
      allowFuzzy: false,
    })
    const canonicalNameToAdd = resolved.skill ? resolved.skill.canonicalName : skillItem.canonicalName

    const currentProfile = await studentStore.getProfile(userId)
    const existingSkills = Array.isArray(currentProfile?.skills) ? currentProfile.skills : []
    const alreadyExists = existingSkills.some(
      (s) => normalizeSkillName(s) === normalizeSkillName(canonicalNameToAdd)
    )

    const nextSkills = alreadyExists ? existingSkills : [...existingSkills, canonicalNameToAdd]
    updatedProfile = await studentStore.updateProfile(userId, { skills: nextSkills })

    // Ensure the synchronized skill is explicitly marked verified on normalizedSkills
    await StudentProfile.updateOne(
      { userId, 'normalizedSkills.canonicalName': canonicalNameToAdd },
      { $set: { 'normalizedSkills.$.verified': true, 'normalizedSkills.$.source': 'manual' } }
    )

    invalidateStudentRecommendationCache(userId)
    scheduleStudentEmbeddingRefresh(userId, { skills: true })

    skillItem.syncedToProfile = true
    profileSynced = true
  }

  await roadmap.save()

  return {
    roadmap: roadmap.toJSON(),
    profileSynced,
    ...(updatedProfile ? { profile: updatedProfile } : {}),
  }
}
