/**
 * Authoritative Canonical Application Status Definitions (Frontend)
 * Mirrors server/src/constants/applicationStatus.js for consistent filtering, badges, stepper, and transitions.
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

export const TERMINAL_STAGES = Object.freeze([
  APPLICATION_STATUS.HIRED,
  APPLICATION_STATUS.REJECTED,
  APPLICATION_STATUS.WITHDRAWN,
])

export const PROGRESSION_STAGES = Object.freeze([
  APPLICATION_STATUS.APPLIED,
  APPLICATION_STATUS.SCREENING,
  APPLICATION_STATUS.SHORTLISTED,
  APPLICATION_STATUS.ASSESSMENT,
  APPLICATION_STATUS.INTERVIEW,
  APPLICATION_STATUS.OFFER,
  APPLICATION_STATUS.HIRED,
])

export const RECRUITER_STAGE_FILTERS = Object.freeze([
  { id: 'all', label: 'All Candidates' },
  { id: APPLICATION_STATUS.APPLIED, label: 'Applied' },
  { id: APPLICATION_STATUS.SCREENING, label: 'Resume Screening' },
  { id: APPLICATION_STATUS.SHORTLISTED, label: 'Shortlisted' },
  { id: APPLICATION_STATUS.ASSESSMENT, label: 'Assessment' },
  { id: APPLICATION_STATUS.INTERVIEW, label: 'Interview' },
  { id: APPLICATION_STATUS.OFFER, label: 'Offer' },
  { id: APPLICATION_STATUS.HIRED, label: 'Hired' },
  { id: APPLICATION_STATUS.REJECTED, label: 'Rejected' },
  { id: APPLICATION_STATUS.WITHDRAWN, label: 'Withdrawn' },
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

/**
 * Mirrors server/src/services/pipelineStateMachine.js ALLOWED_TRANSITIONS
 * so the recruiter UI disables invalid stage transitions upfront (backend still enforces strictly).
 */
export const ALLOWED_RECRUITER_TRANSITIONS = Object.freeze({
  [APPLICATION_STATUS.APPLIED]: [
    APPLICATION_STATUS.SCREENING,
    APPLICATION_STATUS.SHORTLISTED,
    APPLICATION_STATUS.REJECTED,
  ],
  [APPLICATION_STATUS.SCREENING]: [
    APPLICATION_STATUS.SHORTLISTED,
    APPLICATION_STATUS.ASSESSMENT,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.APPLIED,
  ],
  [APPLICATION_STATUS.SHORTLISTED]: [
    APPLICATION_STATUS.ASSESSMENT,
    APPLICATION_STATUS.INTERVIEW,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.SCREENING,
  ],
  [APPLICATION_STATUS.ASSESSMENT]: [
    APPLICATION_STATUS.INTERVIEW,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.SHORTLISTED,
  ],
  [APPLICATION_STATUS.INTERVIEW]: [
    APPLICATION_STATUS.OFFER,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.ASSESSMENT,
    APPLICATION_STATUS.SHORTLISTED,
  ],
  [APPLICATION_STATUS.OFFER]: [
    APPLICATION_STATUS.HIRED,
    APPLICATION_STATUS.REJECTED,
    APPLICATION_STATUS.INTERVIEW,
  ],
  [APPLICATION_STATUS.HIRED]: [],
  [APPLICATION_STATUS.REJECTED]: [],
  [APPLICATION_STATUS.WITHDRAWN]: [],
})

const LEGACY_STATUS_MAP = Object.freeze({
  applied: APPLICATION_STATUS.APPLIED,
  screening: APPLICATION_STATUS.SCREENING,
  'resume screening': APPLICATION_STATUS.SCREENING,
  resume_screening: APPLICATION_STATUS.SCREENING,
  'in-review': APPLICATION_STATUS.SCREENING,
  in_review: APPLICATION_STATUS.SCREENING,
  'in review': APPLICATION_STATUS.SCREENING,
  'under review': APPLICATION_STATUS.SCREENING,
  under_review: APPLICATION_STATUS.SCREENING,
  shortlisted: APPLICATION_STATUS.SHORTLISTED,
  assessment: APPLICATION_STATUS.ASSESSMENT,
  interview: APPLICATION_STATUS.INTERVIEW,
  'interview scheduled': APPLICATION_STATUS.INTERVIEW,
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

export function normalizeApplicationStatus(rawStatus) {
  if (!rawStatus || typeof rawStatus !== 'string') return APPLICATION_STATUS.APPLIED
  const key = rawStatus.trim().toLowerCase()
  return LEGACY_STATUS_MAP[key] || APPLICATION_STATUS.APPLIED
}

export function getApplicationStatusLabel(status) {
  const canonical = normalizeApplicationStatus(status)
  return APPLICATION_STATUS_LABELS[canonical] || 'Applied'
}

export function isTerminalStage(status) {
  const canonical = normalizeApplicationStatus(status)
  return TERMINAL_STAGES.includes(canonical)
}

export function getAllowedNextStages(currentStatus) {
  const canonical = normalizeApplicationStatus(currentStatus)
  return ALLOWED_RECRUITER_TRANSITIONS[canonical] || []
}
