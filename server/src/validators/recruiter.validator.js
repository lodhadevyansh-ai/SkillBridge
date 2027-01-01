import { z } from 'zod'
import { MAX_BULK_BATCH_SIZE } from '../services/pipelineStateMachine.js'

const offerDetailsSchema = z
  .object({
    salary: z.union([z.number(), z.string()]).optional().nullable(),
    joiningDate: z.string().optional().nullable(),
    expiresAt: z.string().optional().nullable(),
    acceptedAt: z.string().optional().nullable(),
  })
  .strict()
  .optional()
  .nullable()

export const updateCandidateStageSchema = z
  .object({
    stage: z
      .string({ required_error: 'Candidate stage is required' })
      .trim()
      .min(1, 'Candidate stage cannot be empty'),
    reason: z.string().max(1000, 'Reason cannot exceed 1000 characters').optional().nullable(),
    note: z.string().max(2000, 'Note cannot exceed 2000 characters').optional().nullable(),
    overrideTerminal: z.boolean().optional().default(false),
    offerDetails: offerDetailsSchema,
  })
  .strict()

export const bulkUpdateStageSchema = z
  .object({
    applicationIds: z
      .array(z.string().trim().min(1, 'Application ID cannot be empty'))
      .min(1, 'At least one application ID is required')
      .max(
        MAX_BULK_BATCH_SIZE,
        `Bulk stage updates cannot exceed ${MAX_BULK_BATCH_SIZE} applications per batch`
      ),
    stage: z
      .string({ required_error: 'Target stage is required' })
      .trim()
      .min(1, 'Target stage cannot be empty'),
    reason: z.string().max(1000, 'Reason cannot exceed 1000 characters').optional().nullable(),
    note: z.string().max(2000, 'Note cannot exceed 2000 characters').optional().nullable(),
    overrideTerminal: z.boolean().optional().default(false),
    offerDetails: offerDetailsSchema,
  })
  .strict()

export const scheduleInterviewSchema = z.object({
  interviewDate: z
    .string({ required_error: 'Interview date is required' })
    .trim()
    .min(1, 'Interview date is required'),
  interviewTime: z
    .string({ required_error: 'Interview time is required' })
    .trim()
    .min(1, 'Interview time is required'),
  interviewMode: z.string().optional(),
  meetingUrl: z.string().optional().nullable(),
  instructions: z.string().max(2000).optional().nullable(),
})

export const addNoteSchema = z
  .object({
    text: z.string().optional(),
    note: z.string().optional(),
  })
  .refine(
    (data) => (data.text && data.text.trim().length > 0) || (data.note && data.note.trim().length > 0),
    {
      message: 'Note content cannot be blank',
    }
  )
