import { z } from 'zod'
import { RECRUITER_PIPELINE_CATEGORIES, HEX_COLOR_REGEX } from '../models/HiringPipeline.js'

export const pipelineStageInputSchema = z
  .object({
    stageId: z.string().trim().min(1).max(80).optional(),
    tempId: z.string().trim().min(1).max(80).optional(),
    name: z
      .string({ required_error: 'Stage name is required' })
      .trim()
      .min(1, 'Stage name cannot be empty')
      .max(80, 'Stage name cannot exceed 80 characters'),
    canonicalCategory: z.enum(RECRUITER_PIPELINE_CATEGORIES, {
      errorMap: () => ({
        message: `canonicalCategory must be one of: ${RECRUITER_PIPELINE_CATEGORIES.join(', ')}`,
      }),
    }),
    order: z.number().int().min(0),
    color: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, 'Stage color must be a valid hex color (e.g. #6366F1)')
      .default('#6366F1'),
    isTerminal: z.boolean().default(false),
    allowedNextStageIds: z.array(z.string().trim().min(1)).default([]),
    autoNotifyCandidate: z.boolean().default(true),
  })
  .strict()

export const createPipelineSchema = z
  .object({
    name: z
      .string({ required_error: 'Pipeline name is required' })
      .trim()
      .min(2, 'Pipeline name must be at least 2 characters')
      .max(120, 'Pipeline name cannot exceed 120 characters'),
    isDefault: z.boolean().optional().default(false),
    stages: z
      .array(pipelineStageInputSchema)
      .min(2, 'Pipeline must have at least 2 stages')
      .max(20, 'Pipeline cannot exceed 20 stages'),
  })
  .strict()

export const updatePipelineSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Pipeline name must be at least 2 characters')
      .max(120, 'Pipeline name cannot exceed 120 characters')
      .optional(),
    isDefault: z.boolean().optional(),
    stages: z
      .array(pipelineStageInputSchema)
      .min(2, 'Pipeline must have at least 2 stages')
      .max(20, 'Pipeline cannot exceed 20 stages')
      .optional(),
    stageMigrations: z.record(z.string(), z.string().trim().min(1)).optional(),
  })
  .strict()

export const assignJobPipelineSchema = z
  .object({
    templateId: z.string().trim().min(1).optional(),
    customPipeline: createPipelineSchema.optional(),
    saveAsTemplate: z.boolean().optional().default(false),
    templateName: z.string().trim().min(2).max(120).optional(),
    stageMigrations: z.record(z.string(), z.string().trim().min(1)).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.templateId || data.customPipeline), {
    message: 'Either templateId or customPipeline must be provided.',
  })
