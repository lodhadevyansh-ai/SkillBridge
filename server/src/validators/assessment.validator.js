import { z } from 'zod'
import { ASSESSMENT_TYPES, isValidHttpUrl } from '../models/Assessment.js'

const BLOCKED_EXECUTABLE_EXTENSIONS = /\.(exe|msi|bat|cmd|sh|ps1|dll|scr|vbs|js|jar|com|apk)$/i

const safeHttpUrlSchema = z
  .string()
  .trim()
  .min(8, 'URL is too short')
  .max(1000, 'URL cannot exceed 1000 characters')
  .refine((url) => isValidHttpUrl(url), 'Must be a valid http:// or https:// URL')
  .refine((url) => {
    try {
      const parsed = new URL(url)
      return !BLOCKED_EXECUTABLE_EXTENSIONS.test(parsed.pathname)
    } catch {
      return false
    }
  }, 'Direct executable links are not permitted.')

export const createAssessmentSchema = z
  .object({
    jobId: z.string({ required_error: 'jobId is required' }).trim().min(1, 'jobId is required'),
    title: z
      .string({ required_error: 'Assessment title is required' })
      .trim()
      .min(3, 'Title must be at least 3 characters')
      .max(140, 'Title cannot exceed 140 characters'),
    type: z.enum(ASSESSMENT_TYPES, {
      errorMap: () => ({
        message: `type must be one of: ${ASSESSMENT_TYPES.join(', ')}`,
      }),
    }),
    instructions: z
      .string({ required_error: 'Instructions are required' })
      .trim()
      .min(10, 'Instructions must be at least 10 characters')
      .max(5000, 'Instructions cannot exceed 5000 characters'),
    resourceLinks: z
      .array(safeHttpUrlSchema)
      .max(10, 'At most 10 resource links are allowed')
      .optional()
      .default([]),
    maxScore: z
      .number({ invalid_type_error: 'maxScore must be a number' })
      .positive('maxScore must be a positive number')
      .max(1000, 'maxScore cannot exceed 1000')
      .default(100),
    passingScore: z
      .number({ invalid_type_error: 'passingScore must be a number' })
      .min(0, 'passingScore cannot be negative'),
    defaultDeadlineDays: z
      .number({ invalid_type_error: 'defaultDeadlineDays must be a number' })
      .int('defaultDeadlineDays must be an integer')
      .min(1, 'defaultDeadlineDays must be at least 1')
      .max(60, 'defaultDeadlineDays cannot exceed 60')
      .default(5),
    autoAdvanceOnPass: z.boolean().optional().default(false),
  })
  .strict()
  .refine((data) => data.passingScore <= data.maxScore, {
    message: 'passingScore cannot exceed maxScore',
    path: ['passingScore'],
  })

export const assignAssessmentSchema = z
  .object({
    applicationIds: z
      .array(z.string().trim().min(1, 'Application ID cannot be empty'))
      .min(1, 'At least one applicationId is required')
      .max(50, 'Cannot assign more than 50 candidates in one request'),
    deadlineDays: z
      .number({ invalid_type_error: 'deadlineDays must be a number' })
      .int('deadlineDays must be an integer')
      .min(1, 'deadlineDays must be at least 1')
      .max(60, 'deadlineDays cannot exceed 60')
      .optional(),
  })
  .strict()

export const submitAssessmentSchema = z
  .object({
    submissionUrl: safeHttpUrlSchema,
    submissionNotes: z
      .string()
      .trim()
      .max(3000, 'Submission notes cannot exceed 3000 characters')
      .optional()
      .default(''),
  })
  .strict()

const rubricCriterionSchema = z
  .object({
    criterion: z.string().trim().min(1, 'Criterion name is required').max(120),
    score: z.number().min(0, 'Rubric score cannot be negative'),
    maxScore: z.number().positive('Rubric maxScore must be positive'),
    comment: z.string().trim().max(500).optional().default(''),
  })
  .strict()
  .refine((r) => r.score <= r.maxScore, {
    message: 'Rubric criterion score cannot exceed criterion maxScore',
    path: ['score'],
  })

export const gradeSubmissionSchema = z
  .object({
    score: z
      .number({ invalid_type_error: 'score must be a number' })
      .min(0, 'Score cannot be negative'),
    rubricBreakdown: z.array(rubricCriterionSchema).max(20).optional().default([]),
    feedback: z
      .string()
      .trim()
      .max(3000, 'Feedback cannot exceed 3000 characters')
      .optional()
      .default(''),
    // Accepted for backward-compatible client payloads, ALWAYS ignored in favor of server-derived score >= passingScore
    passed: z.boolean().optional(),
  })
  .strict()
