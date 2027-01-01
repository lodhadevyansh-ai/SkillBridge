import 'dotenv/config'
import { fileURLToPath } from 'url'
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from '../config/database.js'
import {
  User,
  StudentProfile,
  RecruiterProfile,
  Job,
  Application,
  Notification,
  AuditLog,
  AdminSettings,
  EmailLog,
  RefreshToken,
  RevokedToken,
  ResumeParseJob,
  Skill,
  RecommendationFeedback,
  LearningRoadmap,
  HiringPipeline,
  Assessment,
  AssessmentSubmission,
  Interview,
} from '../models/index.js'

export const REGISTERED_MODELS = [
  User,
  StudentProfile,
  RecruiterProfile,
  Job,
  Application,
  Notification,
  AuditLog,
  AdminSettings,
  EmailLog,
  RefreshToken,
  RevokedToken,
  ResumeParseJob,
  Skill,
  RecommendationFeedback,
  LearningRoadmap,
  HiringPipeline,
  Assessment,
  AssessmentSubmission,
  Interview,
]

/**
 * Synchronize (or dry-run diff) Mongoose schema indexes across all registered models.
 * Safe and idempotent to run repeatedly. Never deletes or modifies application documents.
 *
 * @param {Object} [options]
 * @param {boolean} [options.dryRun=false] - When true, inspects index diffs without mutating MongoDB
 * @returns {Promise<Array<{ model: string, toCreate: Array, toDrop: Array, dropped: Array, synced: boolean }>>}
 */
export async function synchronizeAllIndexes({ dryRun = false } = {}) {
  if (!isDatabaseConnected()) {
    throw new Error('Cannot synchronize indexes: MongoDB connection is not active.')
  }

  const report = []

  for (const Model of REGISTERED_MODELS) {
    const modelName = Model.modelName
    // Ensure collection exists before diffing indexes on freshly provisioned databases
    try {
      await Model.createCollection()
    } catch {
      // Collection already exists — safe to ignore
    }

    const diff = await Model.diffIndexes()
    const entry = {
      model: modelName,
      toCreate: diff.toCreate || [],
      toDrop: diff.toDrop || [],
      dropped: [],
      synced: false,
    }

    if (!dryRun) {
      const dropped = await Model.syncIndexes()
      entry.dropped = Array.isArray(dropped) ? dropped : []
      entry.synced = true
    }

    report.push(entry)
  }

  return report
}

async function runCli() {
  const dryRun = process.argv.includes('--dry-run')
  console.log('=====================================================')
  console.log(
    dryRun
      ? '🔍 SkillBridge MongoDB Index Inspection (--dry-run)'
      : '⚙️  SkillBridge MongoDB Index Synchronization'
  )
  console.log('=====================================================')

  try {
    const conn = await connectDatabase()
    if (!conn || !isDatabaseConnected()) {
      throw new Error('MONGODB_URI is required and must connect successfully to sync indexes.')
    }

    const report = await synchronizeAllIndexes({ dryRun })

    for (const item of report) {
      console.log(
        `• ${item.model}: +${item.toCreate.length} to create, -${item.toDrop.length} to drop${
          dryRun ? ' (dry-run)' : ` (synced; dropped: ${item.dropped.length})`
        }`
      )
    }

    console.log('✅ Index operation completed successfully.')
    await disconnectDatabase()
    process.exit(0)
  } catch (err) {
    console.error('❌ Index synchronization failed:', err.message)
    await disconnectDatabase().catch(() => {})
    process.exit(1)
  }
}

const isDirectExecution =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]

if (isDirectExecution) {
  runCli()
}
