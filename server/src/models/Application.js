import mongoose from 'mongoose'
import {
  APPLICATION_STATUS,
  CANONICAL_APPLICATION_STATUSES,
  normalizeApplicationStatus,
} from '../constants/applicationStatus.js'

const noteSchema = new mongoose.Schema(
  {
    id: String,
    authorName: String,
    content: String,
    createdAt: String,
  },
  { _id: false }
)

const interviewSchema = new mongoose.Schema(
  {
    id: String,
    date: String,
    time: String,
    mode: { type: String, enum: ['video', 'in-person', 'phone'], default: 'video' },
    link: String,
    instructions: String,
    scheduledAt: String,
  },
  { _id: false }
)

const timelineItemSchema = new mongoose.Schema(
  {
    status: String,
    date: String,
    note: String,
  },
  { _id: false }
)

const stageHistoryEntrySchema = new mongoose.Schema(
  {
    fromStage: {
      type: String,
      enum: [...CANONICAL_APPLICATION_STATUSES, null],
      default: null,
    },
    toStage: {
      type: String,
      enum: CANONICAL_APPLICATION_STATUSES,
      required: true,
    },
    changedBy: {
      type: String,
      default: null,
    },
    actorRole: {
      type: String,
      enum: ['student', 'recruiter', 'admin', 'system'],
      default: 'system',
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    overrideTerminal: {
      type: Boolean,
      default: false,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
)

const offerDetailsSchema = new mongoose.Schema(
  {
    salary: {
      type: Number,
      min: [0, 'Offer salary cannot be negative'],
      default: undefined,
    },
    joiningDate: {
      type: Date,
      default: undefined,
    },
    expiresAt: {
      type: Date,
      default: undefined,
    },
    acceptedAt: {
      type: Date,
      default: undefined,
    },
  },
  { _id: false }
)

const applicationSchema = new mongoose.Schema(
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
    studentName: { type: String, default: '' },
    studentEmail: { type: String, default: '' },
    studentPhone: { type: String, default: '' },
    jobTitle: { type: String, default: '' },
    company: { type: String, default: '' },
    resumeUrl: { type: String, default: '' },
    resumeName: { type: String, default: '' },
    status: {
      type: String,
      enum: CANONICAL_APPLICATION_STATUSES,
      default: APPLICATION_STATUS.APPLIED,
      set: (value) => normalizeApplicationStatus(value) || value,
      index: true,
    },
    currentStageId: {
      type: String,
      trim: true,
      default: APPLICATION_STATUS.APPLIED,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    hiredAt: {
      type: Date,
      default: null,
    },
    offerDetails: {
      type: offerDetailsSchema,
      default: null,
    },
    appliedAt: {
      type: Date,
      default: Date.now,
    },
    stageHistory: {
      type: [stageHistoryEntrySchema],
      default: [],
    },
    timeline: {
      type: [timelineItemSchema],
      default: [],
    },
    notes: {
      type: [noteSchema],
      default: [],
    },
    interview: {
      type: interviewSchema,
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

// Compound unique index ensuring a student can only apply once to a specific job
applicationSchema.index({ studentId: 1, jobId: 1 }, { unique: true })
applicationSchema.index({ recruiterId: 1, status: 1 })
// Phase 1.3 ESR compound indexes for recruiter pipeline & student application history
applicationSchema.index({ jobId: 1, status: 1, appliedAt: -1 })
applicationSchema.index({ studentId: 1, appliedAt: -1 })
// Phase 3.3 compound index for Kanban board grouping & recency sort
applicationSchema.index({ jobId: 1, currentStageId: 1, updatedAt: -1 })

export const Application =
  mongoose.models.Application || mongoose.model('Application', applicationSchema)
export default Application

