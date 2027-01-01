import 'dotenv/config'
import path from 'path'
import { fileURLToPath } from 'url'
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from '../../config/database.js'
import { Application } from '../../models/Application.js'
import {
  CANONICAL_APPLICATION_STATUSES,
  normalizeApplicationStatus,
} from '../../constants/applicationStatus.js'

const __filename = fileURLToPath(import.meta.url)

/**
 * Phase 3.1 Idempotent Legacy Application Status Normalization Migration
 *
 * Usage:
 *   Dry-run:  node src/db/migrations/001_normalize_application_stages.js --dry-run
 *   Execute:  node src/db/migrations/001_normalize_application_stages.js
 *
 * Recommendation: Always create a MongoDB Atlas snapshot / backup before running in production.
 */
export async function normalizeLegacyApplicationStages({ dryRun = false, silent = false } = {}) {
  if (!isDatabaseConnected()) {
    throw new Error('Cannot run migration: MongoDB connection is not active.')
  }

  // Use raw collection cursor so Mongoose schema setters/enums don't mask raw legacy values
  const collection = Application.collection
  const cursor = collection.find({})

  const summary = {
    dryRun: Boolean(dryRun),
    totalScanned: 0,
    alreadyCanonical: 0,
    migratedCount: 0,
    historyInitializedCount: 0,
    unknownStatusCount: 0,
    unknownRecords: [],
    statusTransitions: {},
  }

  for await (const rawDoc of cursor) {
    summary.totalScanned += 1
    const rawStatus = rawDoc.status
    const normalized = normalizeApplicationStatus(rawStatus)

    if (!normalized) {
      summary.unknownStatusCount += 1
      summary.unknownRecords.push({
        id: rawDoc.id || String(rawDoc._id),
        rawStatus,
      })
      continue
    }

    const isExactCanonical = CANONICAL_APPLICATION_STATUSES.includes(rawStatus)
    const needsStatusUpdate = !isExactCanonical || rawStatus !== normalized
    const needsStageId = rawDoc.currentStageId !== normalized
    const hasStageHistory = Array.isArray(rawDoc.stageHistory) && rawDoc.stageHistory.length > 0
    const needsHistoryInit = !hasStageHistory

    if (!needsStatusUpdate && !needsStageId && !needsHistoryInit) {
      summary.alreadyCanonical += 1
      continue
    }

    const updateSet = {}

    if (needsStatusUpdate) {
      updateSet.status = normalized
      const key = `${String(rawStatus)} -> ${normalized}`
      summary.statusTransitions[key] = (summary.statusTransitions[key] || 0) + 1
    }

    if (needsStageId) {
      updateSet.currentStageId = normalized
    }

    if (needsHistoryInit) {
      const baseTimestamp = rawDoc.appliedAt || rawDoc.createdAt || new Date()
      updateSet.stageHistory = [
        {
          fromStage: null,
          toStage: normalized,
          changedBy: rawDoc.studentId ? String(rawDoc.studentId) : null,
          actorRole: 'system',
          reason: rawDoc.rejectionReason
            ? `Migrated from legacy status '${rawStatus}' (${rawDoc.rejectionReason})`
            : `Migrated from legacy status '${rawStatus}'`,
          overrideTerminal: false,
          timestamp: new Date(baseTimestamp),
        },
      ]
      summary.historyInitializedCount += 1
    }

    if (!dryRun) {
      await collection.updateOne({ _id: rawDoc._id }, { $set: updateSet })
    }

    summary.migratedCount += 1
  }

  if (!silent) {
    console.log(
      `[Migration 001] ${dryRun ? 'DRY-RUN' : 'EXECUTED'} | scanned=${summary.totalScanned}, migrated=${summary.migratedCount}, alreadyCanonical=${summary.alreadyCanonical}, historyInitialized=${summary.historyInitializedCount}, unknown=${summary.unknownStatusCount}`
    )
    if (summary.unknownStatusCount > 0) {
      console.warn(
        `[Migration 001] Unknown statuses left untouched (${summary.unknownStatusCount}):`,
        summary.unknownRecords
      )
    }
  }

  return summary
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  try {
    await connectDatabase()
    await normalizeLegacyApplicationStages({ dryRun, silent: false })
  } catch (err) {
    console.error('[Migration 001] Failed:', err.message)
    process.exitCode = 1
  } finally {
    await disconnectDatabase()
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)

if (isDirectExecution) {
  main()
}
