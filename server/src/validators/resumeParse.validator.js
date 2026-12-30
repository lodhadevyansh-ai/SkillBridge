import { z } from 'zod'

const trimmedStr = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .default('')

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => !val || /^https?:\/\/.+/i.test(val),
    'URL must start with http:// or https://'
  )
  .optional()
  .default('')

export const parsedPersonalInfoSchema = z
  .object({
    fullName: trimmedStr(80),
    headline: trimmedStr(200),
    location: trimmedStr(100),
    phone: trimmedStr(30),
    about: trimmedStr(4000),
    linkedinUrl: optionalUrl,
    githubUrl: optionalUrl,
    portfolioUrl: optionalUrl,
  })
  .strict()
  .optional()
  .default({})

export const parsedEducationItemSchema = z
  .object({
    institution: z.string().trim().min(1).max(200),
    degree: trimmedStr(150),
    fieldOfStudy: trimmedStr(150),
    startYear: trimmedStr(30),
    endYear: trimmedStr(30),
    grade: trimmedStr(40),
  })
  .strict()

export const parsedExperienceItemSchema = z
  .object({
    title: z.string().trim().min(1).max(150),
    company: z.string().trim().min(1).max(150),
    location: trimmedStr(120),
    startDate: trimmedStr(40),
    endDate: trimmedStr(40),
    current: z.boolean().optional().default(false),
    description: trimmedStr(2000),
  })
  .strict()

export const parsedProjectItemSchema = z
  .object({
    title: z.string().trim().min(1).max(150),
    description: trimmedStr(2000),
    technologies: z.array(z.string().trim().min(1).max(60)).max(25).optional().default([]),
    link: optionalUrl,
    githubUrl: optionalUrl,
  })
  .strict()

export const parsedCertificationItemSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    issuer: trimmedStr(200),
    issueDate: trimmedStr(50),
    credentialUrl: optionalUrl,
  })
  .strict()

export const confidenceScoresSchema = z
  .object({
    skills: z.number().min(0).max(1).default(0),
    education: z.number().min(0).max(1).default(0),
    experience: z.number().min(0).max(1).default(0),
    projects: z.number().min(0).max(1).default(0),
    certifications: z.number().min(0).max(1).default(0),
  })
  .strict()

export const parsedResumeOutputSchema = z
  .object({
    personalInfo: parsedPersonalInfoSchema,
    skills: z.array(z.string().trim().min(1).max(60)).max(60).optional().default([]),
    education: z.array(parsedEducationItemSchema).max(15).optional().default([]),
    experience: z.array(parsedExperienceItemSchema).max(20).optional().default([]),
    projects: z.array(parsedProjectItemSchema).max(20).optional().default([]),
    certifications: z.array(parsedCertificationItemSchema).max(20).optional().default([]),
    confidenceScores: confidenceScoresSchema,
  })
  .strict()

export const ALLOWED_MERGE_SECTIONS = [
  'personalInfo',
  'skills',
  'education',
  'experience',
  'projects',
  'certifications',
]

export const applyParsedProfileSchema = z
  .object({
    selectedSections: z
      .array(z.enum(['personalInfo', 'skills', 'education', 'experience', 'projects', 'certifications']))
      .min(1, 'Select at least one section to apply to your profile.'),
    data: z
      .object({
        personalInfo: parsedPersonalInfoSchema.optional(),
        skills: z.array(z.string().trim().min(1).max(60)).max(60).optional(),
        education: z.array(parsedEducationItemSchema).max(15).optional(),
        experience: z.array(parsedExperienceItemSchema).max(20).optional(),
        projects: z.array(parsedProjectItemSchema).max(20).optional(),
        certifications: z.array(parsedCertificationItemSchema).max(20).optional(),
      })
      .strict(),
  })
  .strict()
