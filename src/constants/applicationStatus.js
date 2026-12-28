/**
 * Authoritative Canonical Application Status Definitions (Frontend)
 * Mirrors server/src/constants/applicationStatus.js for consistent filtering, badges, and analytics.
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

export const RECRUITER_STAGE_FILTERS = Object.freeze([
  { id: 'all', label: 'All Candidates' },
  { id: APPLICATION_STATUS.APPLIED, label: 'Applied' },
  { id: APPLICATION_STATUS.IN_REVIEW, label: 'In Review' },
  { id: APPLICATION_STATUS.SHORTLISTED, label: 'Shortlisted' },
  { id: APPLICATION_STATUS.INTERVIEW, label: 'Interview' },
  { id: APPLICATION_STATUS.OFFER, label: 'Offer' },
  { id: APPLICATION_STATUS.HIRED, label: 'Hired' },
  { id: APPLICATION_STATUS.REJECTED, label: 'Rejected' },
])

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
  'in review': APPLICATION_STATUS.IN_REVIEW,
  'under review': APPLICATION_STATUS.IN_REVIEW,
  shortlisted: APPLICATION_STATUS.SHORTLISTED,
  interview: APPLICATION_STATUS.INTERVIEW,
  'interview scheduled': APPLICATION_STATUS.INTERVIEW,
  offer: APPLICATION_STATUS.OFFER,
  'offer extended': APPLICATION_STATUS.OFFER,
  selected: APPLICATION_STATUS.OFFER,
  'selected / offer': APPLICATION_STATUS.OFFER,
  hired: APPLICATION_STATUS.HIRED,
  rejected: APPLICATION_STATUS.REJECTED,
  'not selected': APPLICATION_STATUS.REJECTED,
  withdrawn: APPLICATION_STATUS.WITHDRAWN,
})

export function normalizeApplicationStatus(rawStatus) {
  if (!rawStatus || typeof rawStatus !== 'string') return APPLICATION_STATUS.IN_REVIEW
  const key = rawStatus.trim().toLowerCase()
  return LEGACY_STATUS_MAP[key] || APPLICATION_STATUS.IN_REVIEW
}

export function getApplicationStatusLabel(status) {
  const canonical = normalizeApplicationStatus(status)
  return APPLICATION_STATUS_LABELS[canonical] || 'In Review'
}
