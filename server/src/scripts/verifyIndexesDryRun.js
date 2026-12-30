import fs from 'fs'
import { fileURLToPath } from 'url'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from '../config/database.js'
import { synchronizeAllIndexes } from './syncIndexes.js'

function detectLocalMongod() {
  if (process.env.MONGOMS_SYSTEM_BINARY && fs.existsSync(process.env.MONGOMS_SYSTEM_BINARY)) {
    return process.env.MONGOMS_SYSTEM_BINARY
  }
  const candidates = [
    'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    '/usr/bin/mongod',
    '/usr/local/bin/mongod',
  ]
  return candidates.find((p) => fs.existsSync(p))
}

/**
 * Run an isolated database index dry-run & verification against an ephemeral
 * in-memory MongoMemoryServer instance (standalone, non-transactional).
 * Never connects to production or local developer MongoDB databases.
 */
export async function runIsolatedIndexDryRun() {
  const originalUri = process.env.MONGODB_URI
  const originalNodeEnv = process.env.NODE_ENV
  let mongod = null

  try {
    process.env.NODE_ENV = 'test'
    const systemBinary = detectLocalMongod()
    mongod = await MongoMemoryServer.create({
      ...(systemBinary ? { binary: { systemBinary } } : {}),
    })

    const isolatedUri = mongod.getUri('skillbridge_ci_index_dryrun')
    process.env.MONGODB_URI = isolatedUri

    const conn = await connectDatabase()
    if (!conn || !isDatabaseConnected()) {
      throw new Error('Failed to connect Mongoose to isolated MongoMemoryServer instance.')
    }

    // 1. Dry-run diff on clean database to verify schema index definitions
    const dryRunReport = await synchronizeAllIndexes({ dryRun: true })
    const plannedCreates = dryRunReport.reduce((acc, item) => acc + item.toCreate.length, 0)

    // 2. Apply indexes on the ephemeral instance to prove all expected indexes build cleanly without conflicts
    const syncReport = await synchronizeAllIndexes({ dryRun: false })

    // 3. Re-run dry-run diff to confirm idempotency (0 pending creates / drops)
    const verifyReport = await synchronizeAllIndexes({ dryRun: true })
    const remainingDiffs = verifyReport.reduce(
      (acc, item) => acc + item.toCreate.length + item.toDrop.length,
      0
    )

    if (remainingDiffs !== 0) {
      throw new Error(
        `Index verification failed: ${remainingDiffs} unexpected index diff(s) remained after synchronization.`
      )
    }

    return {
      modelsChecked: syncReport.length,
      plannedCreates,
      remainingDiffs,
      report: syncReport,
    }
  } finally {
    await disconnectDatabase().catch(() => {})
    if (mongod) {
      await mongod.stop().catch(() => {})
    }
    if (originalUri !== undefined) {
      process.env.MONGODB_URI = originalUri
    } else {
      delete process.env.MONGODB_URI
    }
    if (originalNodeEnv !== undefined) {
      process.env.NODE_ENV = originalNodeEnv
    } else {
      delete process.env.NODE_ENV
    }
  }
}

const isDirectExecution =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]

if (isDirectExecution) {
  console.log('🔍 Running isolated MongoDB index dry-run verification...')
  runIsolatedIndexDryRun()
    .then((result) => {
      for (const item of result.report) {
        console.log(
          `  ✓ ${item.model}: verified (+${item.toCreate.length} created cleanly, -${item.dropped.length} dropped)`
        )
      }
      console.log(
        `✅ Isolated index dry-run passed across ${result.modelsChecked} models (${result.plannedCreates} schema indexes verified, ${result.remainingDiffs} remaining diffs).`
      )
      process.exit(0)
    })
    .catch((err) => {
      console.error('❌ Isolated index dry-run failed:', err.message)
      process.exit(1)
    })
}
