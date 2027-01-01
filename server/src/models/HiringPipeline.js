import crypto from 'crypto'
import mongoose from 'mongoose'
import { APPLICATION_STATUS } from '../constants/applicationStatus.js'

/**
 * Recruiter-managed canonical categories (excludes candidate-initiated `withdrawn`).
 */
export const RECRUITER_PIPELINE_CATEGORIES = Object.freeze([
  APPLICATION_STATUS.APPLIED,
  APPLICATION_STATUS.SCREENING,
  APPLICATION_STATUS.SHORTLISTED,
  APPLICATION_STATUS.ASSESSMENT,
  APPLICATION_STATUS.INTERVIEW,
  APPLICATION_STATUS.OFFER,
  APPLICATION_STATUS.HIRED,
  APPLICATION_STATUS.REJECTED,
])

export const HEX_COLOR_REGEX = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/

const stageConfigSchema = new mongoose.Schema(
  {
    stageId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    canonicalCategory: {
      type: String,
      required: true,
      enum: RECRUITER_PIPELINE_CATEGORIES,
    },
    order: {
      type: Number,
      required: true,
      min: 0,
    },
    color: {
      type: String,
      required: true,
      trim: true,
      match: [HEX_COLOR_REGEX, 'Stage color must be a valid hex color (e.g. #6366F1)'],
      default: '#6366F1',
    },
    isTerminal: {
      type: Boolean,
      default: false,
    },
    allowedNextStageIds: {
      type: [String],
      default: [],
    },
    autoNotifyCandidate: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
)

const hiringPipelineSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    recruiterId: {
      type: String,
      required: true,
      index: true,
    },
    jobId: {
      type: String,
      default: null,
      index: true,
    },
    sourceTemplateId: {
      type: String,
      default: null,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    stages: {
      type: [stageConfigSchema],
      required: true,
      validate: {
        validator(stages) {
          return Array.isArray(stages) && stages.length >= 2
        },
        message: 'A hiring pipeline must define at least 2 stages.',
      },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v
        return ret
      },
    },
  }
)

// Roadmap-specified compound index for fast recruiter template & job-pipeline lookups
hiringPipelineSchema.index({ recruiterId: 1, jobId: 1 })
hiringPipelineSchema.index({ recruiterId: 1, isDefault: 1 })

/**
 * Generate a unique server-side stageId that never depends on mutable display names.
 */
export function generateStageId(prefix = 'stg') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

/**
 * Generate a unique pipeline ID.
 */
export function generatePipelineId() {
  return `pipe_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
}

/**
 * Factory producing a fresh, independent 8-stage default pipeline matching Phase 3.1.
 * Stable stageIds match canonical keys so legacy applications resolve seamlessly.
 */
export function createDefaultPipelineStages() {
  return [
    {
      stageId: APPLICATION_STATUS.APPLIED,
      name: 'Applied',
      canonicalCategory: APPLICATION_STATUS.APPLIED,
      order: 0,
      color: '#64748B',
      isTerminal: false,
      allowedNextStageIds: [
        APPLICATION_STATUS.SCREENING,
        APPLICATION_STATUS.SHORTLISTED,
        APPLICATION_STATUS.REJECTED,
      ],
      autoNotifyCandidate: false,
    },
    {
      stageId: APPLICATION_STATUS.SCREENING,
      name: 'Resume Screening',
      canonicalCategory: APPLICATION_STATUS.SCREENING,
      order: 1,
      color: '#3B82F6',
      isTerminal: false,
      allowedNextStageIds: [
        APPLICATION_STATUS.SHORTLISTED,
        APPLICATION_STATUS.ASSESSMENT,
        APPLICATION_STATUS.REJECTED,
        APPLICATION_STATUS.APPLIED,
      ],
      autoNotifyCandidate: true,
    },
    {
      stageId: APPLICATION_STATUS.SHORTLISTED,
      name: 'Shortlisted',
      canonicalCategory: APPLICATION_STATUS.SHORTLISTED,
      order: 2,
      color: '#8B5CF6',
      isTerminal: false,
      allowedNextStageIds: [
        APPLICATION_STATUS.ASSESSMENT,
        APPLICATION_STATUS.INTERVIEW,
        APPLICATION_STATUS.REJECTED,
        APPLICATION_STATUS.SCREENING,
      ],
      autoNotifyCandidate: true,
    },
    {
      stageId: APPLICATION_STATUS.ASSESSMENT,
      name: 'Assessment',
      canonicalCategory: APPLICATION_STATUS.ASSESSMENT,
      order: 3,
      color: '#F59E0B',
      isTerminal: false,
      allowedNextStageIds: [
        APPLICATION_STATUS.INTERVIEW,
        APPLICATION_STATUS.REJECTED,
        APPLICATION_STATUS.SHORTLISTED,
      ],
      autoNotifyCandidate: true,
    },
    {
      stageId: APPLICATION_STATUS.INTERVIEW,
      name: 'Interview',
      canonicalCategory: APPLICATION_STATUS.INTERVIEW,
      order: 4,
      color: '#6366F1',
      isTerminal: false,
      allowedNextStageIds: [
        APPLICATION_STATUS.OFFER,
        APPLICATION_STATUS.REJECTED,
        APPLICATION_STATUS.ASSESSMENT,
        APPLICATION_STATUS.SHORTLISTED,
      ],
      autoNotifyCandidate: true,
    },
    {
      stageId: APPLICATION_STATUS.OFFER,
      name: 'Offer',
      canonicalCategory: APPLICATION_STATUS.OFFER,
      order: 5,
      color: '#10B981',
      isTerminal: false,
      allowedNextStageIds: [
        APPLICATION_STATUS.HIRED,
        APPLICATION_STATUS.REJECTED,
        APPLICATION_STATUS.INTERVIEW,
      ],
      autoNotifyCandidate: true,
    },
    {
      stageId: APPLICATION_STATUS.HIRED,
      name: 'Hired',
      canonicalCategory: APPLICATION_STATUS.HIRED,
      order: 6,
      color: '#059669',
      isTerminal: true,
      allowedNextStageIds: [],
      autoNotifyCandidate: true,
    },
    {
      stageId: APPLICATION_STATUS.REJECTED,
      name: 'Rejected',
      canonicalCategory: APPLICATION_STATUS.REJECTED,
      order: 7,
      color: '#EF4444',
      isTerminal: true,
      allowedNextStageIds: [],
      autoNotifyCandidate: true,
    },
  ]
}

export function buildDefaultPipelinePayload({
  recruiterId,
  jobId = null,
  name = 'Standard Hiring Pipeline',
  isDefault = false,
  sourceTemplateId = null,
}) {
  return {
    id: generatePipelineId(),
    recruiterId,
    jobId,
    sourceTemplateId,
    name,
    isDefault,
    stages: createDefaultPipelineStages(),
  }
}

/**
 * Centralized structural validator for HiringPipeline stage arrays.
 * Returns `{ valid: boolean, errors: string[] }`.
 */
export function validatePipelineStages(stages) {
  const errors = []

  if (!Array.isArray(stages) || stages.length < 2) {
    return { valid: false, errors: ['Pipeline must include at least 2 stages.'] }
  }

  if (stages.length > 20) {
    return { valid: false, errors: ['Pipeline cannot exceed 20 stages.'] }
  }

  const seenIds = new Set()
  const seenOrders = new Set()
  let hasInitialStage = false
  let hasTerminalStage = false

  for (let i = 0; i < stages.length; i += 1) {
    const s = stages[i]
    if (!s || typeof s !== 'object') {
      errors.push(`Stage at index ${i} must be an object.`)
      continue
    }

    const stageId = typeof s.stageId === 'string' ? s.stageId.trim() : ''
    if (!stageId) {
      errors.push(`Stage at index ${i} is missing a valid stageId.`)
    } else if (seenIds.has(stageId)) {
      errors.push(`Duplicate stageId '${stageId}' is not allowed.`)
    } else {
      seenIds.add(stageId)
    }

    const name = typeof s.name === 'string' ? s.name.trim() : ''
    if (!name) {
      errors.push(`Stage '${stageId || i}' must have a non-empty name.`)
    }

    if (!RECRUITER_PIPELINE_CATEGORIES.includes(s.canonicalCategory)) {
      errors.push(
        `Stage '${name || stageId}' has invalid canonicalCategory '${s.canonicalCategory}'.`
      )
    }

    if (!Number.isInteger(s.order) || s.order < 0) {
      errors.push(`Stage '${name || stageId}' must have a non-negative integer order.`)
    } else if (seenOrders.has(s.order)) {
      errors.push(`Duplicate stage order value ${s.order} is not allowed.`)
    } else {
      seenOrders.add(s.order)
    }

    if (typeof s.color !== 'string' || !HEX_COLOR_REGEX.test(s.color.trim())) {
      errors.push(`Stage '${name || stageId}' has invalid hex color '${s.color}'.`)
    }

    if (!s.isTerminal && s.canonicalCategory === APPLICATION_STATUS.APPLIED) {
      hasInitialStage = true
    }

    if (s.isTerminal) {
      hasTerminalStage = true
      if (Array.isArray(s.allowedNextStageIds) && s.allowedNextStageIds.length > 0) {
        errors.push(`Terminal stage '${name || stageId}' cannot define outgoing transitions.`)
      }
    }
  }

  if (!hasInitialStage) {
    errors.push("Pipeline must include at least one non-terminal initial stage with canonicalCategory 'applied'.")
  }

  if (!hasTerminalStage) {
    errors.push('Pipeline must include at least one terminal stage (e.g. Hired or Rejected).')
  }

  // Validate all allowedNextStageIds references exist and are not self-referencing
  for (const s of stages) {
    if (!s || !Array.isArray(s.allowedNextStageIds)) continue
    const stageId = typeof s.stageId === 'string' ? s.stageId.trim() : ''
    for (const nextId of s.allowedNextStageIds) {
      if (nextId === stageId) {
        errors.push(`Stage '${s.name || stageId}' cannot transition to itself.`)
      } else if (!seenIds.has(nextId)) {
        errors.push(
          `Stage '${s.name || stageId}' references unknown next stageId '${nextId}'.`
        )
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export const HiringPipeline =
  mongoose.models.HiringPipeline || mongoose.model('HiringPipeline', hiringPipelineSchema)

export default HiringPipeline
