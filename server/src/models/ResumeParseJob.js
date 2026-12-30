import mongoose from 'mongoose'

const confidenceRange = {
  type: Number,
  min: 0,
  max: 1,
  default: 0,
}

const resumeParseJobSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
      index: true,
    },
    resumeId: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'parsed', 'verified', 'failed'],
      default: 'queued',
      required: true,
    },
    rawTextHash: {
      type: String,
      default: '',
    },
    extractedData: {
      type: new mongoose.Schema(
        {
          personalInfo: { type: mongoose.Schema.Types.Mixed, default: {} },
          skills: { type: [String], default: [] },
          education: { type: [mongoose.Schema.Types.Mixed], default: [] },
          experience: { type: [mongoose.Schema.Types.Mixed], default: [] },
          projects: { type: [mongoose.Schema.Types.Mixed], default: [] },
          certifications: { type: [mongoose.Schema.Types.Mixed], default: [] },
        },
        { _id: false }
      ),
      default: () => ({
        personalInfo: {},
        skills: [],
        education: [],
        experience: [],
        projects: [],
        certifications: [],
      }),
    },
    confidenceScores: {
      type: new mongoose.Schema(
        {
          skills: confidenceRange,
          education: confidenceRange,
          experience: confidenceRange,
          projects: confidenceRange,
          certifications: confidenceRange,
        },
        { _id: false }
      ),
      default: () => ({
        skills: 0,
        education: 0,
        experience: 0,
        projects: 0,
        certifications: 0,
      }),
    },
    warnings: {
      type: [String],
      default: [],
    },
    errorMessage: {
      type: String,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v
        return ret
      },
    },
  }
)

resumeParseJobSchema.index({ userId: 1, createdAt: -1 })
resumeParseJobSchema.index({ userId: 1, resumeId: 1, createdAt: -1 })

export const ResumeParseJob =
  mongoose.models.ResumeParseJob || mongoose.model('ResumeParseJob', resumeParseJobSchema)

export default ResumeParseJob
