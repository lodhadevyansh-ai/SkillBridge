/**
 * Repeatable server-side latency benchmark for Phase 2.4 Semantic Job Matching.
 * Measures:
 * - Mocked embedding generation + persistence latency
 * - Cached embedding retrieval latency from MongoDB (.select('+profileEmbedding') / .select('+jobEmbedding'))
 * - 1536-dim cosine similarity calculation latency
 * - Taxonomy skill overlap & overall computeMatch() latency
 */
import { performance } from 'perf_hooks'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { StudentProfile, Job } from '../models/index.js'
import { seedSkills } from '../db/seedSkills.js'
import { refreshTaxonomyCache } from '../services/skillTaxonomyService.js'
import {
  cosineSimilarity,
  refreshStudentEmbedding,
  refreshJobEmbedding,
} from '../services/embeddingService.js'
import { computeMatch } from '../services/semanticMatcherService.js'

function buildDeterministicVector(seed, dims = 1536) {
  const vec = new Array(dims)
  for (let i = 0; i < dims; i += 1) {
    vec[i] = Math.sin((i + 1) * seed * 0.013)
  }
  return vec
}

async function runBenchmark() {
  const mongod = await MongoMemoryServer.create()
  process.env.MONGODB_URI = `${mongod.getUri()}skillbridge_semantic_bench`

  try {
    await connectDatabase()
    await seedSkills({ silent: true })
    await refreshTaxonomyCache()

    await StudentProfile.create({
      userId: 'bench_student_1',
      fullName: 'Bench Student',
      headline: 'Full-Stack React & Node.js Engineer',
      about: 'Building scalable MongoDB and TypeScript platforms.',
      skills: ['React', 'Node.js', 'MongoDB', 'TypeScript', 'Docker'],
      normalizedSkills: [
        { id: 'ns_react', canonicalName: 'React', category: 'Frontend Development', source: 'manual', verified: true },
        { id: 'ns_node', canonicalName: 'Node.js', category: 'Backend Development', source: 'manual', verified: true },
        { id: 'ns_mongo', canonicalName: 'MongoDB', category: 'Databases', source: 'manual', verified: true },
        { id: 'ns_ts', canonicalName: 'TypeScript', category: 'Programming Languages', source: 'manual', verified: true },
        { id: 'ns_docker', canonicalName: 'Docker', category: 'DevOps', source: 'manual', verified: true },
      ],
      totalExperienceMonths: 18,
      education: [{ degree: 'B.Tech', fieldOfStudy: 'Computer Science' }],
      location: 'Bengaluru, India',
    })

    await Job.create({
      id: 'bench_job_1',
      title: 'Full-Stack JavaScript Engineer',
      company: 'Acme Cloud',
      recruiterId: 'bench_rec_1',
      type: 'Full-time',
      arrangement: 'Remote',
      location: 'Bengaluru, India',
      experience: '1-3 years',
      description: 'Build production React, Node.js, MongoDB, and Kubernetes web services.',
      skills: ['React', 'Node.js', 'MongoDB', 'Kubernetes', 'TypeScript'],
      status: 'Active',
    })

    const studentVec = buildDeterministicVector(1.0, 1536)
    const jobVec = buildDeterministicVector(1.05, 1536)

    // 1. Embedding persistence latency (with mocked 1536d adapter)
    const tGen0 = performance.now()
    await refreshStudentEmbedding('bench_student_1', {
      providerAdapter: async () => ({ embedding: studentVec, model: 'text-embedding-3-small', dimensions: 1536 }),
    })
    await refreshJobEmbedding('bench_job_1', {
      providerAdapter: async () => ({ embedding: jobVec, model: 'text-embedding-3-small', dimensions: 1536 }),
    })
    const genPersistMs = (performance.now() - tGen0) / 2

    // 2. Cached embedding retrieval latency from MongoDB (50 iterations)
    let studentDoc
    let jobDoc
    const retrievalSamples = []
    for (let i = 0; i < 50; i += 1) {
      const t0 = performance.now()
      ;[studentDoc, jobDoc] = await Promise.all([
        StudentProfile.findOne({ userId: 'bench_student_1' }).select('+profileEmbedding').lean(),
        Job.findOne({ id: 'bench_job_1' }).select('+jobEmbedding').lean(),
      ])
      retrievalSamples.push(performance.now() - t0)
    }

    // 3. 1536-dim cosine similarity latency (200 iterations)
    const cosineSamples = []
    for (let i = 0; i < 200; i += 1) {
      const t0 = performance.now()
      cosineSimilarity(studentDoc.profileEmbedding, jobDoc.jobEmbedding)
      cosineSamples.push(performance.now() - t0)
    }

    // 4. Overall hybrid computeMatch() latency (200 iterations)
    const matchSamples = []
    let sampleResult
    for (let i = 0; i < 200; i += 1) {
      const t0 = performance.now()
      sampleResult = computeMatch(studentDoc, jobDoc)
      matchSamples.push(performance.now() - t0)
    }

    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length
    const p95 = (arr) => {
      const sorted = [...arr].sort((a, b) => a - b)
      return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
    }

    console.log('=====================================================')
    console.log('⚡ SkillBridge Phase 2.4 Semantic Matching Benchmark')
    console.log('=====================================================')
    console.log(`Embedding dimensions:         1536 (text-embedding-3-small)`)
    console.log(`Embedding persist avg:        ${genPersistMs.toFixed(3)} ms (mocked provider + MongoDB write)`)
    console.log(`Cached DB retrieval avg/p95:  ${avg(retrievalSamples).toFixed(3)} ms / ${p95(retrievalSamples).toFixed(3)} ms`)
    console.log(`Cosine similarity avg/p95:    ${avg(cosineSamples).toFixed(3)} ms / ${p95(cosineSamples).toFixed(3)} ms`)
    console.log(`Full computeMatch() avg/p95:  ${avg(matchSamples).toFixed(3)} ms / ${p95(matchSamples).toFixed(3)} ms`)
    console.log(`Sample result:                mode=${sampleResult.matchingMode}, overall=${sampleResult.overallScore}%, semantic=${sampleResult.breakdown.semantic}%, skills=${sampleResult.breakdown.skills}%`)
    console.log('=====================================================')
  } finally {
    await disconnectDatabase().catch(() => {})
    await mongod.stop().catch(() => {})
  }
}

runBenchmark().catch((err) => {
  console.error('❌ Semantic matching benchmark failed:', err)
  process.exit(1)
})
