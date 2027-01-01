import mongoose from 'mongoose'

export const INTERVIEW_MODES = Object.freeze(['video', 'in-person', 'phone'])
export const INTERVIEW_STATUSES = Object.freeze([
  'scheduled',
  'completed',
  'cancelled',
  'rescheduled',
  'no_show',
])
export const INTERVIEW_RECOMMENDATIONS = Object.freeze([
  'strong_hire',
  'hire',
  'neutral',
  'no_hire',
])

const interviewerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Interviewer name is required'],
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 160,
      default: '',
    },
    role: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
  },
  { _id: false }
)

const rescheduleHistorySchema = new mongoose.Schema(
  {
    previousScheduledAt: {
      type: Date,
      required: true,
    },
    newScheduledAt: {
      type: Date,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    rescheduledBy: {
      type: String,
      required: true,
    },
    rescheduledAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
)

const criteriaScoreSchema = new mongoose.Schema(
  {
    criterion: {
      type: String,
      required: [true, 'Criterion name is required'],
      trim: true,
      maxlength: 100,
    },
    score: {
      type: Number,
      required: [true, 'Criterion score is required'],
      min: [1, 'Score must be at least 1'],
      max: [5, 'Score cannot exceed 5'],
      validate: {
        validator: Number.isInteger,
        message: 'Score must be an integer between 1 and 5',
      },
    },
    comment: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
  },
  { _id: false }
)

const feedbackSchema = new mongoose.Schema(
  {
    criteriaScores: {
      type: [criteriaScoreSchema],
      default: [],
    },
    overallRating: {
      type: Number,
      required: [true, 'Overall rating is required'],
      min: [1, 'Overall rating must be between 1 and 5'],
      max: [5, 'Overall rating must be between 1 and 5'],
    },
    recommendation: {
      type: String,
      required: [true, 'Recommendation is required'],
      enum: {
        values: INTERVIEW_RECOMMENDATIONS,
        message: 'Recommendation must be strong_hire, hire, neutral, or no_hire',
      },
    },
    summary: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: '',
    },
    submittedBy: {
      type: String,
      required: true,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
)

const interviewSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    applicationId: {
      type: String,
      required: [true, 'Application ID is required'],
      index: true,
    },
    jobId: {
      type: String,
      required: [true, 'Job ID is required'],
      index: true,
    },
    studentId: {
      type: String,
      required: [true, 'Student ID is required'],
      index: true,
    },
    recruiterId: {
      type: String,
      required: [true, 'Recruiter ID is required'],
      index: true,
    },
    roundNumber: {
      type: Number,
      required: [true, 'Round number is required'],
      min: [1, 'Round number must be a positive integer'],
      max: [20, 'Round number cannot exceed 20'],
      validate: {
        validator: Number.isInteger,
        message: 'Round number must be a positive integer',
      },
    },
    roundName: {
      type: String,
      required: [true, 'Round name is required'],
      trim: true,
      minlength: [2, 'Round name must be at least 2 characters'],
      maxlength: [120, 'Round name cannot exceed 120 characters'],
    },
    scheduledAt: {
      type: Date,
      required: [true, 'Scheduled date/time is required'],
      validate: {
        validator: (val) => val instanceof Date && !Number.isNaN(val.getTime()),
        message: 'scheduledAt must be a valid date',
      },
    },
    durationMinutes: {
      type: Number,
      required: [true, 'Duration in minutes is required'],
      min: [5, 'Duration must be at least 5 minutes'],
      max: [480, 'Duration cannot exceed 480 minutes'],
      default: 45,
      validate: {
        validator: Number.isInteger,
        message: 'Duration must be an integer number of minutes',
      },
    },
    timezone: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'UTC',
    },
    mode: {
      type: String,
      enum: {
        values: INTERVIEW_MODES,
        message: 'Interview mode must be video, in-person, or phone',
      },
      default: 'video',
    },
    meetingLink: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    instructions: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: '',
    },
    interviewers: {
      type: [interviewerSchema],
      default: [],
    },
    status: {
      type: String,
      enum: {
        values: INTERVIEW_STATUSES,
        message: 'Invalid interview status',
      },
      default: 'scheduled',
      index: true,
    },
    rescheduleHistory: {
      type: [rescheduleHistorySchema],
      default: [],
    },
    feedback: {
      type: feedbackSchema,
      default: null,
    },
    legacyMigrated: {
      type: Boolean,
      default: false,
    },
    legacyInterviewId: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
)

// Roadmap indexes for multi-round queries and recruiter conflict checks
interviewSchema.index({ applicationId: 1, roundNumber: 1 })
interviewSchema.index({ recruiterId: 1, scheduledAt: 1 })
// Student upcoming interviews lookup
interviewSchema.index({ studentId: 1, scheduledAt: 1 })

export const Interview = mongoose.models.Interview || mongoose.model('Interview', interviewSchema)
