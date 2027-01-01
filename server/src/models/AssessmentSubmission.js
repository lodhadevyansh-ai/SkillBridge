import crypto from 'crypto'
import mongoose from 'mongoose'

export const SUBMISSION_STATUSES = Object.freeze(['assigned', 'submitted', 'graded', 'expired'])

export function generateSubmissionId() {
  return `asub_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
}

const rubricItemSchema = new mongoose.Schema(
  {
    criterion: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    score: {
      type: Number,
      required: true,
      min: 0,
    },
    maxScore: {
      type: Number,
      required: true,
      min: 1,
    },
    comment: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  { _id: false }
)

const assessmentSubmissionSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    assessmentId: {
      type: String,
      required: true,
      index: true,
    },
    applicationId: {
      type: String,
      required: true,
      index: true,
    },
    jobId: {
      type: String,
      required: true,
      index: true,
    },
    studentId: {
      type: String,
      required: true,
      index: true,
    },
    recruiterId: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      required: true,
      enum: SUBMISSION_STATUSES,
      default: 'assigned',
      index: true,
    },
    submissionUrl: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    submissionNotes: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: '',
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    dueAt: {
      type: Date,
      required: true,
      index: true,
    },
    score: {
      type: Number,
      min: 0,
      default: null,
    },
    rubricBreakdown: {
      type: [rubricItemSchema],
      default: [],
    },
    feedback: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: '',
    },
    passed: {
      type: Boolean,
      default: null,
    },
    gradedBy: {
      type: String,
      default: null,
    },
    gradedAt: {
      type: Date,
      default: null,
    },
    autoAdvanceResult: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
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

// Unique compound index guaranteeing a candidate cannot be assigned the same assessment twice
assessmentSubmissionSchema.index({ assessmentId: 1, applicationId: 1 }, { unique: true })
assessmentSubmissionSchema.index({ studentId: 1, status: 1, dueAt: 1 })
assessmentSubmissionSchema.index({ recruiterId: 1, jobId: 1, status: 1 })

export const AssessmentSubmission =
  mongoose.models.AssessmentSubmission ||
  mongoose.model('AssessmentSubmission', assessmentSubmissionSchema)

export default AssessmentSubmission
