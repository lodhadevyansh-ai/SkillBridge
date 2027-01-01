/**
 * Authoritative Canonical Application Status Definitions (Backend)
 * Single source of truth for Mongoose schema, state machine, controllers, stores, and analytics.
 *
 * Phase 3.1: 8 recruiter-managed stages + candidate-initiated `withdrawn`.
 */

export const APPLICATION_STATUS = Object.freeze({
  APPLIED: 'applied',
  SCREENING: 'screening',
  SHORTLISTED: 'shortlisted',
  ASSESSMENT: 'assessment',
  INTERVIEW: 'interview',
  OFFER: 'offer',
  HIRED: 'hired',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
})

export const CANONICAL_APPLICATION_STATUSES = Object.freeze(Object.values(APPLICATION_STATUS))

export const TERMINAL_APPLICATION_STATUSES = Object.freeze([
  APPLICATION_STATUS.HIRED,
  APPLICATION_STATUS.REJECTED,
  APPLICATION_STATUS.WITHDRAWN,
])

export const ACTIVE_PIPELINE_STAGES = Object.freeze([
  APPLICATION_STATUS.APPLIED,
  APPLICATION_STATUS.SCREENING,
  APPLICATION_STATUS.SHORTLISTED,
  APPLICATION_STATUS.ASSESSMENT,
  APPLICATION_STATUS.INTERVIEW,
  APPLICATION_STATUS.OFFER,
  APPLICATION_STATUS.HIRED,
])

export const APPLICATION_STATUS_LABELS = Object.freeze({
  [APPLICATION_STATUS.APPLIED]: 'Applied',
  [APPLICATION_STATUS.SCREENING]: 'Resume Screening',
  [APPLICATION_STATUS.SHORTLISTED]: 'Shortlisted',
  [APPLICATION_STATUS.ASSESSMENT]: 'Assessment',
  [APPLICATION_STATUS.INTERVIEW]: 'Interview',
  [APPLICATION_STATUS.OFFER]: 'Offer',
  [APPLICATION_STATUS.HIRED]: 'Hired',
  [APPLICATION_STATUS.REJECTED]: 'Rejected',
  [APPLICATION_STATUS.WITHDRAWN]: 'Withdrawn',
})

const LEGACY_STATUS_MAP = Object.freeze({
  applied: APPLICATION_STATUS.APPLIED,
  screening: APPLICATION_STATUS.SCREENING,
  'resume screening': APPLICATION_STATUS.SCREENING,
  resume_screening: APPLICATION_STATUS.SCREENING,
  'in-review': APPLICATION_STATUS.SCREENING,
  in_review: APPLICATION_STATUS.SCREENING,
  inreview: APPLICATION_STATUS.SCREENING,
  'in review': APPLICATION_STATUS.SCREENING,
  'under review': APPLICATION_STATUS.SCREENING,
  under_review: APPLICATION_STATUS.SCREENING,
  shortlisted: APPLICATION_STATUS.SHORTLISTED,
  assessment: APPLICATION_STATUS.ASSESSMENT,
  'technical assessment': APPLICATION_STATUS.ASSESSMENT,
  interview: APPLICATION_STATUS.INTERVIEW,
  'interview scheduled': APPLICATION_STATUS.INTERVIEW,
  interview_scheduled: APPLICATION_STATUS.INTERVIEW,
  offer: APPLICATION_STATUS.OFFER,
  offered: APPLICATION_STATUS.OFFER,
  'offer extended': APPLICATION_STATUS.OFFER,
  selected: APPLICATION_STATUS.OFFER,
  'selected / offer': APPLICATION_STATUS.OFFER,
  hired: APPLICATION_STATUS.HIRED,
  rejected: APPLICATION_STATUS.REJECTED,
  'not selected': APPLICATION_STATUS.REJECTED,
  withdrawn: APPLICATION_STATUS.WITHDRAWN,
})

/**
 * Normalize any legacy or mixed-case status value into a canonical status key.
 * Returns null if the status is unrecognized.
 *
 * @param {string} rawStatus
 * @returns {string|null}
 */
export function normalizeApplicationStatus(rawStatus) {
  if (!rawStatus || typeof rawStatus !== 'string') return null
  const key = rawStatus.trim().toLowerCase()
  return LEGACY_STATUS_MAP[key] || null
}

/**
 * Resolve a human-readable label for any canonical or legacy status.
 *
 * @param {string} status
 * @returns {string}
 */
export function getApplicationStatusLabel(status) {
  const canonical = normalizeApplicationStatus(status)
  if (!canonical) return 'Applied'
  return APPLICATION_STATUS_LABELS[canonical] || canonical
}

export function isValidApplicationStatus(rawStatus) {
  return normalizeApplicationStatus(rawStatus) !== null
}

export function isTerminalApplicationStatus(status) {
  const canonical = normalizeApplicationStatus(status)
  return canonical ? TERMINAL_APPLICATION_STATUSES.includes(canonical) : false
}
