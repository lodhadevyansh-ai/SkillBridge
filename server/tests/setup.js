import mongoose from 'mongoose'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { synchronizeAllIndexes } from '../src/scripts/syncIndexes.js'

/**
 * Safety guard: strictly blocks automated tests from ever connecting to
 * a non-local / production / Atlas MongoDB URI.
 */
export function assertSafeTestUri(uri) {
  if (!uri || typeof uri !== 'string') {
    throw new Error(
      'TEST SAFETY ERROR: TEST_MONGODB_URI / MONGODB_URI is not set. Refusing to run without isolated MongoMemoryReplSet.'
    )
  }
  const lower = uri.toLowerCase()
  const isLocalHost =
    lower.startsWith('mongodb://127.0.0.1:') || lower.startsWith('mongodb://localhost:')
  const isSrv = lower.startsWith('mongodb+srv://')
  if (!isLocalHost || isSrv) {
    throw new Error(
      `TEST SAFETY ERROR: Refusing to connect tests to non-local MongoDB URI. Only local MongoMemoryReplSet URIs are permitted.`
    )
  }
}

/**
 * Derive an isolated database URI for the current test file/worker so parallel Vitest
 * workers never collide on collections while sharing one fast MongoMemoryReplSet instance.
 */
export function buildIsolatedWorkerUri(suiteSlug = 'default') {
  const baseUri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI
  assertSafeTestUri(baseUri)
  const sanitized = String(suiteSlug)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 32)
  const dbName = `sb_test_${sanitized}`
  return baseUri.replace(/\/skillbridge_test(\?|$)/, `/${dbName}$1`)
}

/**
 * Connect Mongoose to the isolated in-memory MongoDB replica set and sync all schema indexes.
 */
export async function connectTestDatabase(suiteSlug = 'default') {
  process.env.NODE_ENV = 'test'
  const workerUri = buildIsolatedWorkerUri(suiteSlug)
  assertSafeTestUri(workerUri)

  if (mongoose.connection.readyState === 1) {
    await disconnectDatabase()
  }

  process.env.MONGODB_URI = workerUri
  await connectDatabase()
  await synchronizeAllIndexes({ dryRun: false })
  return mongoose.connection
}

/**
 * Clear all documents from every collection while preserving indexes (fast & deterministic).
 */
export async function clearTestDatabase() {
  if (mongoose.connection.readyState !== 1) return
  const collections = mongoose.connection.collections
  const promises = Object.values(collections).map((collection) => collection.deleteMany({}))
  await Promise.all(promises)
}

/**
 * Disconnect Mongoose cleanly after a suite finishes.
 */
export async function disconnectTestDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await disconnectDatabase()
  }
}
