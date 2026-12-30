/**
 * Repeatable server-side latency benchmark for GET /api/skills/search logic (skillTaxonomyService.searchSkills).
 * Measures cold-cache load + search latency, warm-cache average latency, and p95 latency
 * against an isolated in-memory MongoDB instance seeded with the full 520-skill curated dataset.
 */
import { performance } from 'perf_hooks'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { seedSkills } from '../db/seedSkills.js'
import {
  invalidateTaxonomyCache,
  searchSkills,
  getTaxonomyCacheStats,
} from '../services/skillTaxonomyService.js'

const BENCHMARK_QUERIES = [
  { q: 'react' },
  { q: 'reactjs' },
  { q: 'node' },
  { q: 'k8s' },
  { q: 'python' },
  { q: 'docker' },
  { q: 'typescript' },
  { q: 'typscrpt' }, // fuzzy typo query
  { q: 'sql', category: 'Databases' },
  { q: 'ml' },
  { q: 'aws', category: 'Cloud Computing' },
  { q: 'figma' },
]

async function runBenchmark() {
  const mongod = await MongoMemoryServer.create()
  const uri = `${mongod.getUri()}skillbridge_taxonomy_bench`
  process.env.MONGODB_URI = uri

  try {
    await connectDatabase()
    const seedResult = await seedSkills({ silent: true })

    // 1. Cold-cache measurement (forces MongoDB load + map construction + search)
    invalidateTaxonomyCache()
    const coldStart = performance.now()
    await searchSkills('react', { limit: 15 })
    const coldMs = performance.now() - coldStart

    const stats = getTaxonomyCacheStats()

    // 2. Warm-cache measurement across 240 search requests (20 iterations x 12 realistic queries)
    const warmSamples = []
    for (let iter = 0; iter < 20; iter += 1) {
      for (const params of BENCHMARK_QUERIES) {
        const t0 = performance.now()
        await searchSkills(params.q, { category: params.category || '', limit: 15 })
        warmSamples.push(performance.now() - t0)
      }
    }

    warmSamples.sort((a, b) => a - b)
    const avgMs = warmSamples.reduce((acc, v) => acc + v, 0) / warmSamples.length
    const p95Index = Math.min(warmSamples.length - 1, Math.floor(warmSamples.length * 0.95))
    const p95Ms = warmSamples[p95Index]
    const maxMs = warmSamples[warmSamples.length - 1]

    console.log('=====================================================')
    console.log('⚡ SkillBridge Skill Search Benchmark (Server-Side)')
    console.log('=====================================================')
    console.log(`Records seeded:       ${seedResult.totalDataset} (cache active=${stats.activeCount}, aliases=${stats.aliasCount}, source=${stats.source})`)
    console.log(`Cold-cache latency:   ${coldMs.toFixed(3)} ms`)
    console.log(`Warm-cache samples:   ${warmSamples.length}`)
    console.log(`Warm-cache average:   ${avgMs.toFixed(3)} ms`)
    console.log(`Warm-cache p95:       ${p95Ms.toFixed(3)} ms`)
    console.log(`Warm-cache max:       ${maxMs.toFixed(3)} ms`)
    console.log(`Under 30ms target:    ${p95Ms < 30 ? 'PASS (< 30ms)' : 'FAIL (>= 30ms)'}`)
    console.log('=====================================================')

    if (p95Ms >= 30) {
      process.exitCode = 1
    }
  } finally {
    await disconnectDatabase().catch(() => {})
    await mongod.stop().catch(() => {})
  }
}

runBenchmark().catch((err) => {
  console.error('❌ Benchmark failed:', err)
  process.exit(1)
})
