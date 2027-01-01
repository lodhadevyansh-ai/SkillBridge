import 'dotenv/config'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from '../../config/database.js'
import { Application } from '../../models/Application.js'
import { Interview } from '../../models/Interview.js'

/**
 * Normalize legacy interview mode strings into the canonical enum ('video' | 'in-person' | 'phone').
 */
export function normalizeLegacyInterviewMode(rawMode = '') {
  const val = String(rawMode || '').trim().toLowerCase()
  if (val.includes('phone') || val.includes('call') || val.includes('tel')) return 'phone'
  if (val.includes('person') || val.includes('office') || val.includes('onsite') || val.includes('on-site')) {
    return 'in-person'
  }
  return 'video'
}

/**
 * Convert legacy `{ date, time, scheduledAt }` fields into a valid UTC Date.
 * Returns null if the legacy record is malformed / unparseable.
 */
export function parseLegacyInterviewDateTime(legacy = {}) {
  if (!legacy || typeof legacy !== 'object') return null

  const dateStr = typeof legacy.date === 'string' ? legacy.date.trim() : ''
  const timeStr = typeof legacy.time === 'string' ? legacy.time.trim() : ''

  // 1. Try combining explicit date + time first
  if (dateStr) {
    if (timeStr) {
      // ISO date YYYY-MM-DD + 24h HH:MM
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && /^\d{1,2}:\d{2}(:\d{2})?$/.test(timeStr)) {
        const paddedTime = timeStr.length === 4 ? `0${timeStr}` : timeStr
        const combinedIso = `${dateStr}T${paddedTime.length === 5 ? `${paddedTime}:00` : paddedTime}Z`
        const d = new Date(combinedIso)
        if (!Number.isNaN(d.getTime())) return d
      }
      // Generic human-readable date + time (e.g., "2026-06-15 10:30 AM" or "May 12, 2026 2:00 PM")
      const parsedCombined = new Date(`${dateStr} ${timeStr}`)
      if (!Number.isNaN(parsedCombined.getTime())) return parsedCombined
    }

    const parsedDateOnly = new Date(dateStr)
    if (!Number.isNaN(parsedDateOnly.getTime())) return parsedDateOnly
  }

  // 2. Fallback to legacy scheduledAt timestamp if valid
  if (legacy.scheduledAt) {
    const parsedScheduled = new Date(legacy.scheduledAt)
    if (!Number.isNaN(parsedScheduled.getTime())) return parsedScheduled
  }

  return null
}

/**
 * Idempotent migration of embedded `Application.interview` objects into the standalone `Interview` collection.
 * Preserves original embedded `Application.interview` data for safe rollback and backward compatibility.
 *
 * @param {Object} [options]
 * @param {boolean} [options.dryRun=false] - Preview without writing to MongoDB
 * @param {Object} [options.logger=console] - Logger with .log/.warn/.error
 * @returns {Promise<{ scanned: number, migrated: number, skipped: number, failed: number, errors: Array }>}
 */
export async function migrateLegacyInterviews({ dryRun = false, logger = console } = {}) {
  if (!isDatabaseConnected()) {
    throw new Error('Cannot migrate legacy interviews: MongoDB connection is not active.')
  }

  const apps = await Application.find({
    interview: { $ne: null },
  }).lean()

  const summary = {
    scanned: apps.length,
    migrated: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  }

  for (const app of apps) {
    const legacy = app.interview
    if (!legacy || typeof legacy !== 'object') {
      summary.skipped += 1
      continue
    }

    // Must have at least one meaningful interview field
    const hasContent = Boolean(legacy.date || legacy.time || legacy.link || legacy.scheduledAt || legacy.id)
    if (!hasContent) {
      summary.skipped += 1
      continue
    }

    // Validate required relational keys
    if (!app.id || !app.jobId || !app.studentId || !app.recruiterId) {
      summary.failed += 1
      summary.errors.push({
        applicationId: app.id || String(app._id),
        reason: 'Missing required application/job/student/recruiter reference',
      })
      continue
    }

    const scheduledAt = parseLegacyInterviewDateTime(legacy)
    if (!scheduledAt) {
      summary.failed += 1
      summary.errors.push({
        applicationId: app.id,
        reason: `Malformed legacy interview date/time (date="${legacy.date || ''}", time="${legacy.time || ''}")`,
      })
      continue
    }

    // Idempotency check: skip if already migrated for this application (by legacyInterviewId or round 1)
    const legacyId = legacy.id || `legacy_${app.id}`
    const existing = await Interview.findOne({
      applicationId: app.id,
      $or: [{ legacyInterviewId: legacyId }, { roundNumber: 1, legacyMigrated: true }],
    })
      .select('_id id')
      .lean()

    if (existing) {
      summary.skipped += 1
      continue
    }

    const interviewDoc = {
      id: `int_${crypto.randomUUID().slice(0, 12)}`,
      applicationId: app.id,
      jobId: app.jobId,
      studentId: app.studentId,
      recruiterId: app.recruiterId,
      roundNumber: 1,
      roundName: 'Interview Round 1',
      scheduledAt,
      durationMinutes: 45,
      timezone: 'UTC',
      mode: normalizeLegacyInterviewMode(legacy.mode),
      meetingLink: typeof legacy.link === 'string' ? legacy.link.trim() : '',
      instructions: typeof legacy.instructions === 'string' ? legacy.instructions.trim() : '',
      interviewers: [],
      status: 'scheduled',
      rescheduleHistory: [],
      feedback: null,
      legacyMigrated: true,
      legacyInterviewId: legacyId,
    }

    if (!dryRun) {
      try {
        await Interview.create(interviewDoc)
        summary.migrated += 1
      } catch (err) {
        summary.failed += 1
        summary.errors.push({
          applicationId: app.id,
          reason: err.message,
        })
      }
    } else {
      summary.migrated += 1
    }
  }

  logger.log(
    `[InterviewMigration${dryRun ? ':DRY-RUN' : ''}] scanned=${summary.scanned} migrated=${summary.migrated} skipped=${summary.skipped} failed=${summary.failed}`
  )
  return summary
}

async function runCli() {
  const dryRun = process.argv.includes('--dry-run')
  console.log('=====================================================')
  console.log(
    dryRun
      ? '🔍 SkillBridge Legacy Interview Migration (--dry-run)'
      : '⚙️  SkillBridge Legacy Interview Migration'
  )
  console.log('=====================================================')

  try {
    await connectDatabase()
    const summary = await migrateLegacyInterviews({ dryRun })
    if (summary.errors.length > 0) {
      console.warn('⚠️  Malformed/failed legacy records:', summary.errors)
    }
  } finally {
    await disconnectDatabase()
  }
}

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMainModule) {
  runCli().catch((err) => {
    console.error('❌ Legacy interview migration failed:', err)
    process.exit(1)
  })
}
