import mongoose from 'mongoose'

const jobSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
    },
    company: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
    },
    companySlug: {
      type: String,
      trim: true,
    },
    recruiterId: {
      type: String,
      required: true,
      index: true,
    },
    // Phase 3.2 Configurable Hiring Pipeline reference
    pipelineId: {
      type: String,
      default: null,
      index: true,
    },
    type: {
      type: String,
      required: true,
      enum: ['Full-time', 'Internship', 'Part-time', 'Contract'],
      default: 'Full-time',
    },
    arrangement: {
      type: String,
      required: true,
      enum: ['Remote', 'Hybrid', 'On-site'],
      default: 'Remote',
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    stipend: {
      type: String,
      trim: true,
    },
    minSalary: {
      type: Number,
      default: 0,
    },
    experience: {
      type: String,
      trim: true,
      default: 'Fresher / 0-1 yr',
    },
    description: {
      type: String,
      trim: true,
    },
    requirements: {
      type: [String],
      default: [],
    },
    skills: {
      type: [String],
      default: [],
      index: true,
    },
    preferredSkills: {
      type: [String],
      default: [],
    },
    educationRequirement: {
      type: String,
      trim: true,
      default: '',
    },
    applicantsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    shortlistedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Phase 3.1 canonical stage counters kept atomically synchronized with Application transitions
    stageCounts: {
      applied: { type: Number, default: 0, min: 0 },
      screening: { type: Number, default: 0, min: 0 },
      shortlisted: { type: Number, default: 0, min: 0 },
      assessment: { type: Number, default: 0, min: 0 },
      interview: { type: Number, default: 0, min: 0 },
      offer: { type: Number, default: 0, min: 0 },
      hired: { type: Number, default: 0, min: 0 },
      rejected: { type: Number, default: 0, min: 0 },
      withdrawn: { type: Number, default: 0, min: 0 },
    },
    status: {
      type: String,
      enum: ['Active', 'Draft', 'Closed'],
      default: 'Active',
      index: true,
    },
    closesOn: {
      type: String,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    // Phase 2.4 Semantic Matching Vector Embedding (never exposed in default queries or JSON)
    jobEmbedding: {
      type: [Number],
      select: false,
      default: undefined,
    },
    embeddingModel: { type: String, default: null },
    embeddingDimensions: { type: Number, default: null },
    embeddingContentHash: { type: String, default: null },
    embeddingStatus: {
      type: String,
      enum: ['pending', 'fresh', 'stale', 'failed'],
      default: 'pending',
    },
    embeddingUpdatedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v
        delete ret.jobEmbedding
        return ret
      },
    },
  }
)

jobSchema.index({ status: 1, recruiterId: 1 })
jobSchema.index({ company: 1, status: 1 })
// Phase 1.3 ESR compound indexes for production query patterns
jobSchema.index({ status: 1, type: 1, arrangement: 1, minSalary: -1, createdAt: -1 })
jobSchema.index({ skills: 1, status: 1 })
jobSchema.index({ recruiterId: 1, createdAt: -1 })
jobSchema.index({ isArchived: 1, status: 1, createdAt: -1 })

export const Job = mongoose.models.Job || mongoose.model('Job', jobSchema)
export default Job

