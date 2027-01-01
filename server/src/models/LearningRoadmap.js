import mongoose from 'mongoose'

export const ROADMAP_SKILL_STATUSES = ['pending', 'in_progress', 'completed']
export const ROADMAP_PRIORITIES = ['High', 'Medium', 'Low']

const milestoneSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    estimatedHours: { type: Number, min: 0, max: 500, default: 2 },
    order: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ROADMAP_SKILL_STATUSES,
      default: 'pending',
    },
  },
  { _id: false }
)

const roadmapSkillSchema = new mongoose.Schema(
  {
    skillSlug: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
    canonicalName: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, default: 'Other' },
    priority: {
      type: String,
      enum: ROADMAP_PRIORITIES,
      default: 'Medium',
    },
    priorityScore: { type: Number, min: 0, max: 100, default: 50 },
    isMandatory: { type: Boolean, default: true },
    isPrerequisite: { type: Boolean, default: false },
    demandFrequency: { type: Number, min: 0, max: 100, default: null },
    jobsRequiringCount: { type: Number, min: 0, default: 0 },
    estHours: { type: Number, min: 0, max: 2000, default: 10 },
    status: {
      type: String,
      enum: ROADMAP_SKILL_STATUSES,
      default: 'pending',
    },
    syncedToProfile: { type: Boolean, default: false },
    prerequisites: { type: [String], default: [] },
    milestones: { type: [milestoneSchema], default: [] },
  },
  { _id: false }
)

const learningRoadmapSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    mode: {
      type: String,
      required: true,
      enum: ['job', 'role'],
    },
    targetJobId: {
      type: String,
      trim: true,
      default: null,
    },
    targetJobTitle: {
      type: String,
      trim: true,
      default: null,
    },
    targetRole: {
      type: String,
      trim: true,
      default: null,
    },
    jobsAnalyzedCount: {
      type: Number,
      min: 0,
      default: 1,
    },
    coveragePercent: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    matchedMandatorySkills: { type: [String], default: [] },
    missingMandatorySkills: { type: [String], default: [] },
    matchedPreferredSkills: { type: [String], default: [] },
    missingPreferredSkills: { type: [String], default: [] },
    totalEstimatedHours: { type: Number, min: 0, default: 0 },
    unresolvedDependencies: { type: [String], default: [] },
    missingSkills: {
      type: [roadmapSkillSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'learning_roadmaps',
    toJSON: {
      transform(doc, ret) {
        ret.id = String(ret._id)
        delete ret.__v
        return ret
      },
    },
  }
)

// Ensure no duplicate skillSlug inside missingSkills
learningRoadmapSchema.pre('validate', function () {
  if (Array.isArray(this.missingSkills)) {
    const seen = new Set()
    this.missingSkills = this.missingSkills.filter((item) => {
      if (!item?.skillSlug || seen.has(item.skillSlug)) return false
      seen.add(item.skillSlug)
      return true
    })
  }
})

// Indexes for user-scoped roadmap retrieval and reuse
learningRoadmapSchema.index({ userId: 1, updatedAt: -1 })
learningRoadmapSchema.index({ userId: 1, targetJobId: 1 })
learningRoadmapSchema.index({ userId: 1, targetRole: 1 })

export const LearningRoadmap =
  mongoose.models.LearningRoadmap || mongoose.model('LearningRoadmap', learningRoadmapSchema)
