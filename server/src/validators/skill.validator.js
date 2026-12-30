import { z } from 'zod'
import { SKILL_CATEGORIES, LEARNING_RESOURCE_TYPES } from '../models/Skill.js'

const learningResourceInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Resource title is required').max(200),
    url: z
      .string()
      .trim()
      .url('Resource URL must be a valid URL')
      .refine((val) => val.startsWith('http://') || val.startsWith('https://'), {
        message: 'Resource URL must use http or https protocol',
      }),
    provider: z.string().trim().max(120).optional().default(''),
    resourceType: z.enum(LEARNING_RESOURCE_TYPES).optional().default('documentation'),
  })
  .strict()

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const createSkillSchema = z
  .object({
    canonicalName: z.string().trim().min(1, 'Canonical name is required').max(100),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(slugRegex, 'Slug must contain lowercase alphanumeric characters and hyphens only')
      .max(120)
      .optional(),
    category: z.enum(SKILL_CATEGORIES, {
      errorMap: () => ({ message: 'Invalid taxonomy category' }),
    }),
    aliases: z.array(z.string().trim().min(1).max(100)).max(50).optional().default([]),
    parentSkillSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(slugRegex, 'Invalid parentSkillSlug format')
      .max(120)
      .nullable()
      .optional()
      .default(null),
    relatedSlugs: z
      .array(z.string().trim().toLowerCase().regex(slugRegex, 'Invalid related slug format').max(120))
      .max(30)
      .optional()
      .default([]),
    learningResources: z.array(learningResourceInputSchema).max(20).optional().default([]),
    demandScore: z.number().min(0).max(100).optional().default(50),
    learningTips: z.string().trim().max(600).optional().default(''),
    estHours: z.number().min(0).max(2000).optional().default(10),
    isActive: z.boolean().optional().default(true),
  })
  .strict()

export const updateSkillSchema = z
  .object({
    canonicalName: z.string().trim().min(1).max(100).optional(),
    category: z.enum(SKILL_CATEGORIES).optional(),
    aliases: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    parentSkillSlug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(slugRegex, 'Invalid parentSkillSlug format')
      .max(120)
      .nullable()
      .optional(),
    relatedSlugs: z
      .array(z.string().trim().toLowerCase().regex(slugRegex, 'Invalid related slug format').max(120))
      .max(30)
      .optional(),
    learningResources: z.array(learningResourceInputSchema).max(20).optional(),
    demandScore: z.number().min(0).max(100).optional(),
    learningTips: z.string().trim().max(600).optional(),
    estHours: z.number().min(0).max(2000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field must be provided',
  })

export const mergeSkillsSchema = z
  .object({
    sourceSkillId: z.string().trim().min(1, 'sourceSkillId is required'),
    targetSkillId: z.string().trim().min(1, 'targetSkillId is required'),
  })
  .strict()
  .refine((data) => data.sourceSkillId !== data.targetSkillId, {
    message: 'sourceSkillId and targetSkillId must refer to distinct skills',
    path: ['targetSkillId'],
  })
