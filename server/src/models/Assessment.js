import crypto from 'crypto'
import mongoose from 'mongoose'

export const ASSESSMENT_TYPES = Object.freeze(['coding', 'design', 'case_study', 'mcq'])

export function generateAssessmentId() {
  return `asmt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
}

export function isValidHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    const parsed = new URL(value.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const assessmentSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    jobId: {
      type: String,
      required: true,
      index: true,
    },
    recruiterId: {
      type: String,
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 140,
    },
    type: {
      type: String,
      required: true,
      enum: ASSESSMENT_TYPES,
    },
    instructions: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 5000,
    },
    resourceLinks: {
      type: [String],
      default: [],
      validate: {
        validator(links) {
          if (!Array.isArray(links) || links.length > 10) return false
          return links.every((url) => isValidHttpUrl(url))
        },
        message: 'resourceLinks must be an array of up to 10 valid http/https URLs.',
      },
    },
    maxScore: {
      type: Number,
      required: true,
      min: [1, 'maxScore must be positive'],
      max: [1000, 'maxScore cannot exceed 1000'],
      default: 100,
    },
    passingScore: {
      type: Number,
      required: true,
      min: [0, 'passingScore cannot be negative'],
      validate: {
        validator(val) {
          return typeof val === 'number' && val <= this.maxScore
        },
        message: 'passingScore cannot exceed maxScore.',
      },
    },
    defaultDeadlineDays: {
      type: Number,
      required: true,
      min: [1, 'defaultDeadlineDays must be at least 1'],
      max: [60, 'defaultDeadlineDays cannot exceed 60'],
      default: 5,
    },
    autoAdvanceOnPass: {
      type: Boolean,
      default: false,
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

assessmentSchema.index({ jobId: 1, recruiterId: 1 })
assessmentSchema.index({ recruiterId: 1, createdAt: -1 })

export const Assessment =
  mongoose.models.Assessment || mongoose.model('Assessment', assessmentSchema)

export default Assessment
