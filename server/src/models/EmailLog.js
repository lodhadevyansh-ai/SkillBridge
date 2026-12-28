import mongoose from 'mongoose'

const NINETY_DAYS_SECONDS = 90 * 24 * 60 * 60

const emailLogSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    to: {
      type: [String],
      required: true,
    },
    from: {
      type: String,
      required: true,
      trim: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['delivered', 'failed', 'simulated_delivery', 'skipped'],
      required: true,
      index: true,
    },
    providerId: {
      type: String,
      default: null,
    },
    idempotencyKey: {
      type: String,
      default: null,
      index: true,
    },
    error: {
      type: String,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v
        return ret
      },
    },
  }
)

// TTL index: automatically expire email delivery logs after 90 days
emailLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: NINETY_DAYS_SECONDS })
// Compound index for fast idempotency cooldown lookups
emailLogSchema.index({ idempotencyKey: 1, createdAt: -1 })

export const EmailLog = mongoose.models.EmailLog || mongoose.model('EmailLog', emailLogSchema)
export default EmailLog
