/**
 * Authoritative Canonical Application Status Definitions (Backend)
 * Single source of truth for Mongoose schema, controllers, stores, and analytics.
 */

export const APPLICATION_STATUS = Object.freeze({
  APPLIED: 'applied',
  IN_REVIEW: 'in-review',
  SHORTLISTED: 'shortlisted',
  INTERVIEW: 'interview',
  OFFER: 'offer',
  HIRED: 'hired',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
})

export const CANONICAL_APPLICATION_STATUSES = Object.freeze(Object.values(APPLICATION_STATUS))

export const APPLICATION_STATUS_LABELS = Object.freeze({
  [APPLICATION_STATUS.APPLIED]: 'Applied',
  [APPLICATION_STATUS.IN_REVIEW]: 'In Review',
  [APPLICATION_STATUS.SHORTLISTED]: 'Shortlisted',
  [APPLICATION_STATUS.INTERVIEW]: 'Interview Scheduled',
  [APPLICATION_STATUS.OFFER]: 'Offer Extended',
  [APPLICATION_STATUS.HIRED]: 'Hired',
  [APPLICATION_STATUS.REJECTED]: 'Not Selected',
  [APPLICATION_STATUS.WITHDRAWN]: 'Withdrawn',
})

const LEGACY_STATUS_MAP = Object.freeze({
  applied: APPLICATION_STATUS.APPLIED,
  'in-review': APPLICATION_STATUS.IN_REVIEW,
  in_review: APPLICATION_STATUS.IN_REVIEW,
  inreview: APPLICATION_STATUS.IN_REVIEW,
  'in review': APPLICATION_STATUS.IN_REVIEW,
  'under review': APPLICATION_STATUS.IN_REVIEW,
  under_review: APPLICATION_STATUS.IN_REVIEW,
  shortlisted: APPLICATION_STATUS.SHORTLISTED,
  interview: APPLICATION_STATUS.INTERVIEW,
  'interview scheduled': APPLICATION_STATUS.INTERVIEW,
  interview_scheduled: APPLICATION_STATUS.INTERVIEW,
  offer: APPLICATION_STATUS.OFFER,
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
  if (!canonical) return 'In Review'
  return APPLICATION_STATUS_LABELS[canonical] || canonical
}

export function isValidApplicationStatus(rawStatus) {
  return normalizeApplicationStatus(rawStatus) !== null
}
