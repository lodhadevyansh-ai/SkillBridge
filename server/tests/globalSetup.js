import fs from 'fs'
import { MongoMemoryReplSet } from 'mongodb-memory-server'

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

let replSet = null

/**
 * Vitest Global Setup:
 * Boots ONE isolated in-memory MongoDB Replica Set (WiredTiger) for the entire backend test run.
 * Replica-set mode is required so Phase 1.3 multi-document ACID transactions execute natively.
 */
export async function setup() {
  process.env.NODE_ENV = 'test'
  process.env.JWT_SECRET =
    process.env.TEST_JWT_SECRET || 'skillbridge_isolated_test_jwt_secret_key_min_32_chars_2026'
  process.env.JWT_EXPIRES_IN = '15m'
  // Ensure external third-party credentials are never invoked during automated tests
  process.env.RESEND_API_KEY = ''
  process.env.CLOUDINARY_CLOUD_NAME = ''
  process.env.CLOUDINARY_API_KEY = ''
  process.env.CLOUDINARY_API_SECRET = ''

  const systemBinary = detectLocalMongod()
  replSet = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: 'wiredTiger',
      name: 'skillbridgeTestRs',
    },
    ...(systemBinary ? { binary: { systemBinary } } : {}),
  })

  const baseUri = replSet.getUri('skillbridge_test')
  process.env.TEST_MONGODB_URI = baseUri
  process.env.MONGODB_URI = baseUri
}

export async function teardown() {
  if (replSet) {
    try {
      await replSet.stop({ doCleanup: true, force: true })
    } finally {
      replSet = null
    }
  }
}
