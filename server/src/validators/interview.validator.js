import { z } from 'zod'
import {
  INTERVIEW_MODES,
  INTERVIEW_RECOMMENDATIONS,
} from '../models/Interview.js'

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(1000, 'Meeting link cannot exceed 1000 characters')
  .refine(
    (val) => {
      if (!val) return true
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Meeting link must be a valid HTTP or HTTPS URL' }
  )
  .optional()
  .default('')

const isoDateStringSchema = z
  .string({ required_error: 'scheduledAt is required' })
  .trim()
  .refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: 'scheduledAt must be a valid ISO date/time string',
  })

const interviewerInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Interviewer name is required').max(120),
    email: z
      .string()
      .trim()
      .email('Interviewer email must be valid')
      .max(160)
      .optional()
      .or(z.literal(''))
      .default(''),
    role: z.string().trim().max(120).optional().default(''),
  })
  .strict()

export const scheduleInterviewSchema = z
  .object({
    applicationId: z.string().trim().min(1, 'applicationId is required').max(120),
    roundNumber: z.coerce
      .number()
      .int('roundNumber must be a positive integer')
      .min(1, 'roundNumber must be at least 1')
      .max(20, 'roundNumber cannot exceed 20'),
    roundName: z
      .string()
      .trim()
      .min(2, 'roundName must be at least 2 characters')
      .max(120, 'roundName cannot exceed 120 characters'),
    scheduledAt: isoDateStringSchema,
    durationMinutes: z.coerce
      .number()
      .int('durationMinutes must be an integer')
      .min(5, 'durationMinutes must be at least 5')
      .max(480, 'durationMinutes cannot exceed 480')
      .default(45),
    timezone: z.string().trim().min(1).max(80).optional().default('UTC'),
    mode: z.enum(INTERVIEW_MODES).optional().default('video'),
    meetingLink: optionalHttpUrlSchema,
    instructions: z.string().trim().max(3000).optional().default(''),
    interviewers: z.array(interviewerInputSchema).max(15).optional().default([]),
  })
  .strict()

export const rescheduleInterviewSchema = z
  .object({
    scheduledAt: isoDateStringSchema,
    durationMinutes: z.coerce
      .number()
      .int('durationMinutes must be an integer')
      .min(5, 'durationMinutes must be at least 5')
      .max(480, 'durationMinutes cannot exceed 480')
      .optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    reason: z
      .string()
      .trim()
      .min(2, 'Reschedule reason must be at least 2 characters')
      .max(500, 'Reschedule reason cannot exceed 500 characters'),
  })
  .strict()

const criterionScoreInputSchema = z
  .object({
    criterion: z.string().trim().min(1, 'Criterion name is required').max(100),
    score: z.coerce
      .number()
      .int('Criterion score must be an integer between 1 and 5')
      .min(1, 'Score must be between 1 and 5')
      .max(5, 'Score must be between 1 and 5'),
    comment: z.string().trim().max(1000).optional().default(''),
  })
  .strict()

export const submitFeedbackSchema = z
  .object({
    criteriaScores: z
      .array(criterionScoreInputSchema)
      .min(1, 'At least one evaluation criterion score is required')
      .max(20),
    overallRating: z.coerce
      .number()
      .min(1, 'overallRating must be between 1 and 5')
      .max(5, 'overallRating must be between 1 and 5'),
    recommendation: z.enum(INTERVIEW_RECOMMENDATIONS, {
      errorMap: () => ({
        message: 'recommendation must be one of strong_hire, hire, neutral, or no_hire',
      }),
    }),
    summary: z
      .string()
      .trim()
      .min(5, 'Feedback summary must be at least 5 characters')
      .max(3000, 'Feedback summary cannot exceed 3000 characters'),
  })
  .strict()
