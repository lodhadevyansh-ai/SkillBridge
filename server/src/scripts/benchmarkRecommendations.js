/**
 * Repeatable server-side latency benchmark for Phase 2.5 Personalized Job Recommendations.
 * Seeds 50 active jobs with 1536d embeddings + a student profile + behavioral feedback,
 * then measures cold (uncached) and warm (cached) Top-10 recommendation p95 latency
 * against the < 300 ms roadmap target.
 */
import { performance } from 'perf_hooks'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { StudentProfile, Job } from '../models/index.js'
import { seedSkills } from '../db/seedSkills.js'
import { refreshTaxonomyCache } from '../services/skillTaxonomyService.js'
import {
  buildStudentProfileText,
  buildJobText,
  computeEmbeddingContentHash,
} from '../services/embeddingService.js'
import {
  generateRecommendations,
  clearAllRecommendationCaches,
} from '../services/recommendationService.js'

function makeVec(seed, dims = 1536) {
  const v = new Array(dims)
  for (let i = 0; i < dims; i += 1) {
    v[i] = Math.sin((i + 1) * seed * 0.017)
  }
  return v
}

async function runBenchmark() {
  const mongod = await MongoMemoryServer.create()
  process.env.MONGODB_URI = `${mongod.getUri()}skillbridge_recs_bench`

  try {
    await connectDatabase()
    await seedSkills({ silent: true })
    await refreshTaxonomyCache()

    const studentDoc = {
      userId: 'bench_stu_recs',
      fullName: 'Benchmark Student',
      headline: 'Full-Stack React & Node.js Engineer',
      about: 'Building reliable web platforms with TypeScript and MongoDB.',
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
      profileEmbedding: makeVec(1.0, 1536),
      embeddingModel: 'text-embedding-3-small',
      embeddingDimensions: 1536,
      embeddingStatus: 'fresh',
    }
    studentDoc.embeddingContentHash = computeEmbeddingContentHash(buildStudentProfileText(studentDoc))
    await StudentProfile.create(studentDoc)

    // Seed 50 active jobs with 1536d embeddings
    const skillPools = [
      ['React', 'TypeScript', 'Tailwind CSS'],
      ['Node.js', 'MongoDB', 'Docker'],
      ['Python', 'Django', 'PostgreSQL'],
      ['React', 'Node.js', 'MongoDB', 'Kubernetes'],
      ['Java', 'Spring Boot', 'AWS'],
    ]
    const jobsToInsert = []
    for (let i = 0; i < 50; i += 1) {
      const j = {
        id: `bench_job_${i + 1}`,
        title: `Software Engineer #${i + 1}`,
        company: `Company ${i + 1}`,
        recruiterId: 'bench_rec_1',
        type: i % 3 === 0 ? 'Internship' : 'Full-time',
        arrangement: i % 3 === 0 ? 'Remote' : i % 3 === 1 ? 'Hybrid' : 'On-site',
        location: i % 2 === 0 ? 'Bengaluru, India' : 'Delhi, India',
        experience: '0-2 years',
        description: `Build scalable software systems for role #${i + 1}.`,
        skills: skillPools[i % skillPools.length],
        status: 'Active',
        jobEmbedding: makeVec(1.0 + i * 0.05, 1536),
        embeddingModel: 'text-embedding-3-small',
        embeddingDimensions: 1536,
        embeddingStatus: 'fresh',
      }
      j.embeddingContentHash = computeEmbeddingContentHash(buildJobText(j))
      jobsToInsert.push(j)
    }
    await Job.insertMany(jobsToInsert)

    // 1. Uncached (cold) Top-10 recommendation latency across 30 runs
    const uncachedSamples = []
    for (let i = 0; i < 30; i += 1) {
      clearAllRecommendationCaches()
      const t0 = performance.now()
      await generateRecommendations('bench_stu_recs', {
        page: 1,
        limit: 10,
        recordImpressions: false,
      })
      uncachedSamples.push(performance.now() - t0)
    }

    // 2. Warm cached Top-10 recommendation latency across 50 runs
    const cachedSamples = []
    for (let i = 0; i < 50; i += 1) {
      const t0 = performance.now()
      await generateRecommendations('bench_stu_recs', {
        page: 1,
        limit: 10,
        recordImpressions: false,
      })
      cachedSamples.push(performance.now() - t0)
    }

    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length
    const p95 = (arr) => {
      const sorted = [...arr].sort((a, b) => a - b)
      return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
    }

    const uncachedP95 = p95(uncachedSamples)
    const cachedP95 = p95(cachedSamples)

    console.log('=====================================================')
    console.log('⚡ SkillBridge Phase 2.5 Recommendation Benchmark')
    console.log('=====================================================')
    console.log(`Candidate pool:              50 active jobs (1536d embeddings)`)
    console.log(`Uncached Top-10 avg / p95:   ${avg(uncachedSamples).toFixed(3)} ms / ${uncachedP95.toFixed(3)} ms`)
    console.log(`Cached Top-10 avg / p95:     ${avg(cachedSamples).toFixed(3)} ms / ${cachedP95.toFixed(3)} ms`)
    console.log(`Target (< 300ms p95):        ${uncachedP95 < 300 ? 'PASS (< 300ms)' : 'FAIL (>= 300ms)'}`)
    console.log('=====================================================')

    if (uncachedP95 >= 300) {
      process.exitCode = 1
    }
  } finally {
    await disconnectDatabase().catch(() => {})
    await mongod.stop().catch(() => {})
  }
}

runBenchmark().catch((err) => {
  console.error('❌ Recommendation benchmark failed:', err)
  process.exit(1)
})
