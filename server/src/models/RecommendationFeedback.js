import mongoose from 'mongoose'

export const RECOMMENDATION_ACTIONS = ['impression', 'click', 'save', 'apply', 'dismiss']

export const DISMISS_REASONS = [
  'not_relevant',
  'already_applied',
  'location_mismatch',
  'experience_mismatch',
  'not_interested',
  'other',
]

const recommendationFeedbackSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    jobId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    jobObjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      default: null,
    },
    impressionId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    rankPosition: {
      type: Number,
      required: true,
      min: 1,
      max: 500,
    },
    matchScore: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    action: {
      type: String,
      required: true,
      enum: RECOMMENDATION_ACTIONS,
    },
    dismissReason: {
      type: String,
      enum: [...DISMISS_REASONS, null],
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    collection: 'recommendation_feedback',
  }
)

// Required compound indexes for fast feedback lookup, deduplication, and analytics
recommendationFeedbackSchema.index({ userId: 1, jobId: 1, action: 1 })
recommendationFeedbackSchema.index({ createdAt: -1, action: 1 })
recommendationFeedbackSchema.index({ userId: 1, action: 1, createdAt: -1 })
recommendationFeedbackSchema.index(
  { userId: 1, impressionId: 1, jobId: 1, action: 1 },
  { unique: true, name: 'rec_feedback_dedupe_idx' }
)

export const RecommendationFeedback =
  mongoose.models.RecommendationFeedback ||
  mongoose.model('RecommendationFeedback', recommendationFeedbackSchema)
