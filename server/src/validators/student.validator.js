import { z } from 'zod'
import { DISMISS_REASONS } from '../models/RecommendationFeedback.js'

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80).optional(),
  headline: z.string().max(200).optional().nullable(),
  location: z.string().max(100).optional().nullable(),
  preferredLocation: z.string().max(100).optional().nullable(),
  preferredWorkModes: z.array(z.string().trim().max(30)).max(5).optional(),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().optional(),
  about: z.string().max(4000).optional().nullable(),
  skills: z.array(z.string()).max(80).optional(),
  education: z.array(z.any()).max(20).optional(),
  experience: z.array(z.any()).max(30).optional(),
  projects: z.array(z.any()).max(30).optional(),
  certifications: z.array(z.any()).max(30).optional(),
  github: z.string().optional().nullable(),
  linkedin: z.string().optional().nullable(),
  portfolio: z.string().optional().nullable(),
  githubUrl: z.string().optional().nullable(),
  linkedinUrl: z.string().optional().nullable(),
  portfolioUrl: z.string().optional().nullable(),
  college: z.string().max(150).optional().nullable(),
  degree: z.string().max(150).optional().nullable(),
  classOf: z.string().max(30).optional().nullable(),
  openToWork: z.boolean().optional(),
})

export const verifySkillsSchema = z
  .object({
    action: z.enum(['verify', 'reject'], {
      errorMap: () => ({ message: 'Action must be either "verify" or "reject".' }),
    }),
    skillIds: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    canonicalNames: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  })
  .strict()
  .refine(
    (data) =>
      (Array.isArray(data.skillIds) && data.skillIds.length > 0) ||
      (Array.isArray(data.canonicalNames) && data.canonicalNames.length > 0),
    {
      message: 'Provide at least one skillId or canonicalName to verify or reject.',
      path: ['skillIds'],
    }
  )

export const uploadResumeSchema = z.object({
  name: z.string({ required_error: 'Resume file name is required.' }).trim().min(1, 'Resume file name is required.'),
  fileSize: z.number().max(5 * 1024 * 1024, 'File size exceeds maximum allowed limit of 5 MB.').optional(),
  fileType: z.string().optional(),
  fileData: z.string().optional().nullable(),
  isDefault: z.boolean().optional(),
})

export const recommendationFeedbackSchema = z
  .object({
    impressionId: z.string().trim().min(4, 'impressionId is required').max(120),
    rankPosition: z.number().int().min(1).max(500),
    matchScore: z.number().min(0).max(100).nullable().optional(),
    action: z.enum(['click', 'save', 'apply', 'dismiss'], {
      errorMap: () => ({ message: 'Action must be one of: click, save, apply, dismiss.' }),
    }),
    reason: z.enum(DISMISS_REASONS).nullable().optional(),
  })
  .strict()

export const updateRoadmapSkillSchema = z
  .object({
    status: z
      .enum(['pending', 'in_progress', 'completed'], {
        errorMap: () => ({ message: 'Status must be one of: pending, in_progress, completed.' }),
      })
      .optional(),
    syncToProfile: z.boolean().optional().default(false),
  })
  .strict()
  .refine((data) => data.status !== undefined || data.syncToProfile === true, {
    message: 'Provide a valid status or set syncToProfile to true.',
    path: ['status'],
  })

