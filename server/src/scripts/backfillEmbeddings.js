import 'dotenv/config'
import { fileURLToPath } from 'url'
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from '../config/database.js'
import { StudentProfile, Job } from '../models/index.js'
import {
  getEmbeddingProviderConfig,
  buildStudentProfileText,
  buildJobText,
  computeEmbeddingContentHash,
  refreshStudentEmbedding,
  refreshJobEmbedding,
} from '../services/embeddingService.js'

function parseCliArgs(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run')
  const getNum = (prefix, fallback) => {
    const arg = argv.find((a) => a.startsWith(prefix))
    if (!arg) return fallback
    const val = Number.parseInt(arg.slice(prefix.length), 10)
    return Number.isFinite(val) && val > 0 ? val : fallback
  }
  const onlyArg = argv.find((a) => a.startsWith('--only='))
  const only = onlyArg ? onlyArg.slice('--only='.length).toLowerCase() : 'all'

  return {
    dryRun,
    batchSize: getNum('--batch-size=', 20),
    limit: getNum('--limit=', 500),
    delayMs: getNum('--delay-ms=', 150),
    only,
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Batch backfill embeddings for StudentProfile and Job documents missing or having stale embeddings.
 * Streams records via Mongoose cursors so large collections are never loaded into memory at once.
 */
export async function backfillEmbeddings({
  dryRun = false,
  batchSize = 20,
  limit = 500,
  delayMs = 100,
  only = 'all',
  providerAdapter = null,
  silent = false,
} = {}) {
  if (!isDatabaseConnected()) {
    throw new Error('Cannot backfill embeddings: MongoDB connection is not active.')
  }

  if (!dryRun && !providerAdapter) {
    const cfg = getEmbeddingProviderConfig()
    if (!cfg.configured) {
      throw new Error(
        'No embedding provider configured. Set OPENAI_API_KEY or GEMINI_API_KEY (or pass --dry-run to inspect pending records).'
      )
    }
  }

  const report = {
    dryRun,
    students: { scanned: 0, candidates: 0, updated: 0, unchanged: 0, failed: 0 },
    jobs: { scanned: 0, candidates: 0, updated: 0, unchanged: 0, failed: 0 },
  }

  if (only === 'all' || only === 'students') {
    const cursor = StudentProfile.find({})
      .select(
        'userId headline about skills normalizedSkills education experience projects certifications primaryDomain degree college embeddingContentHash embeddingStatus'
      )
      .lean()
      .cursor({ batchSize })

    for await (const profile of cursor) {
      if (report.students.candidates >= limit) break
      report.students.scanned += 1
      const text = buildStudentProfileText(profile)
      const hash = computeEmbeddingContentHash(text)
      if (!hash) continue

      const needsRefresh =
        profile.embeddingStatus !== 'fresh' || profile.embeddingContentHash !== hash
      if (!needsRefresh) {
        report.students.unchanged += 1
        continue
      }

      report.students.candidates += 1
      if (dryRun) continue

      const res = await refreshStudentEmbedding(profile.userId, { providerAdapter })
      if (res.status === 'updated') {
        report.students.updated += 1
      } else if (res.status === 'unchanged') {
        report.students.unchanged += 1
      } else {
        report.students.failed += 1
      }

      if (delayMs > 0) await sleep(delayMs)
    }
  }

  if (only === 'all' || only === 'jobs') {
    const cursor = Job.find({ isArchived: { $ne: true } })
      .select(
        'id title description requirements skills preferredSkills experience educationRequirement arrangement type embeddingContentHash embeddingStatus'
      )
      .lean()
      .cursor({ batchSize })

    for await (const job of cursor) {
      if (report.jobs.candidates >= limit) break
      report.jobs.scanned += 1
      const text = buildJobText(job)
      const hash = computeEmbeddingContentHash(text)
      if (!hash) continue

      const needsRefresh = job.embeddingStatus !== 'fresh' || job.embeddingContentHash !== hash
      if (!needsRefresh) {
        report.jobs.unchanged += 1
        continue
      }

      report.jobs.candidates += 1
      if (dryRun) continue

      const res = await refreshJobEmbedding(job.id, { providerAdapter })
      if (res.status === 'updated') {
        report.jobs.updated += 1
      } else if (res.status === 'unchanged') {
        report.jobs.unchanged += 1
      } else {
        report.jobs.failed += 1
      }

      if (delayMs > 0) await sleep(delayMs)
    }
  }

  if (!silent) {
    console.log(
      `📊 [Embeddings Backfill${dryRun ? ' DRY-RUN' : ''}] Students: scanned=${report.students.scanned}, candidates=${report.students.candidates}, updated=${report.students.updated}, failed=${report.students.failed} | Jobs: scanned=${report.jobs.scanned}, candidates=${report.jobs.candidates}, updated=${report.jobs.updated}, failed=${report.jobs.failed}`
    )
  }

  return report
}

async function runCli() {
  const args = parseCliArgs()
  console.log('=====================================================')
  console.log(
    args.dryRun
      ? '🔍 SkillBridge Embeddings Backfill (--dry-run)'
      : '⚙️  SkillBridge Embeddings Backfill'
  )
  console.log('=====================================================')

  try {
    const conn = await connectDatabase()
    if (!conn || !isDatabaseConnected()) {
      throw new Error('MONGODB_URI is required and must connect successfully to backfill embeddings.')
    }

    await backfillEmbeddings(args)
    console.log('✅ Embeddings backfill completed.')
    process.exitCode = 0
  } catch (err) {
    console.error('❌ Embeddings backfill failed:', err.message)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

const isDirectExecution =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]

if (isDirectExecution) {
  runCli()
}
