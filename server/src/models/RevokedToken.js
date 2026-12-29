import mongoose from 'mongoose'

const revokedTokenSchema = new mongoose.Schema(
  {
    jti: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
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

// TTL index: automatically remove revoked JWT entries once their natural expiry passes
revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const RevokedToken =
  mongoose.models.RevokedToken || mongoose.model('RevokedToken', revokedTokenSchema)
export default RevokedToken
