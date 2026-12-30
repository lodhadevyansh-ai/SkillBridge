import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config({ quiet: true })

const DEV_FALLBACK_JWT_SECRET = 'skillbridge_jwt_secret_key_production_grade_2026'

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isValidMongoUri(value) {
  return /^mongodb(\+srv)?:\/\/.+/.test(value)
}

const optionalTrimmedString = z
  .string()
  .transform((v) => v.trim())
  .optional()
  .default('')

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce
      .number({ invalid_type_error: 'PORT must be a valid integer between 1 and 65535.' })
      .int('PORT must be an integer.')
      .min(1, 'PORT must be >= 1.')
      .max(65535, 'PORT must be <= 65535.')
      .default(5000),
    MONGODB_URI: optionalTrimmedString,
    JWT_SECRET: optionalTrimmedString,
    JWT_REFRESH_SECRET: optionalTrimmedString,
    JWT_EXPIRES_IN: z.string().trim().min(1).default('7d'),
    JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).default('15m'),
    FRONTEND_URL: optionalTrimmedString,
    CLIENT_URL: optionalTrimmedString,
    API_DOCS_SERVER_URL: optionalTrimmedString,
    ENABLE_API_DOCS: z.enum(['true', 'false', '']).optional().default(''),
    RESEND_API_KEY: optionalTrimmedString,
    EMAIL_FROM: optionalTrimmedString,
    CLOUDINARY_CLOUD_NAME: optionalTrimmedString,
    CLOUDINARY_API_KEY: optionalTrimmedString,
    CLOUDINARY_API_SECRET: optionalTrimmedString,
    HEALTH_MAX_HEAP_MB: z.coerce.number().int().min(64).max(16384).default(512),
    INITIAL_ADMIN_EMAIL: optionalTrimmedString,
    INITIAL_ADMIN_PASSWORD: optionalTrimmedString,
    // Optional AI / Embedding provider configuration (Phase 2.1 & 2.4)
    EMBEDDING_PROVIDER: z.enum(['openai', 'gemini', 'auto', 'none', '']).optional().default('auto'),
    EMBEDDING_MODEL: optionalTrimmedString,
    OPENAI_API_KEY: optionalTrimmedString,
    GEMINI_API_KEY: optionalTrimmedString,
    GOOGLE_AI_API_KEY: optionalTrimmedString,
    AI_PROVIDER_API_KEY: optionalTrimmedString,
  })
  .superRefine((data, ctx) => {
    const isProd = data.NODE_ENV === 'production'

    // 1. MongoDB URI validation
    if (isProd && !data.MONGODB_URI) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MONGODB_URI'],
        message: 'Missing MONGODB_URI: a MongoDB connection URI is required in production.',
      })
    } else if (data.MONGODB_URI && !isValidMongoUri(data.MONGODB_URI)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MONGODB_URI'],
        message: 'Invalid MONGODB_URI: must start with mongodb:// or mongodb+srv://.',
      })
    }

    // 2. JWT_SECRET validation
    if (isProd) {
      if (!data.JWT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'Missing JWT_SECRET: a strong secret (>= 32 characters) is required in production.',
        })
      } else if (data.JWT_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET does not satisfy required strength (must be at least 32 characters in production).',
        })
      }
    } else if (data.JWT_SECRET && data.JWT_SECRET.length < 16) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 16 characters when explicitly set.',
      })
    }

    // 3. Optional JWT_REFRESH_SECRET strength check when supplied
    if (data.JWT_REFRESH_SECRET && isProd && data.JWT_REFRESH_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must be at least 32 characters in production when configured.',
      })
    }

    // 4. URL-based configuration validation
    if (data.CLIENT_URL && !isValidHttpUrl(data.CLIENT_URL)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CLIENT_URL'],
        message: 'Invalid CLIENT_URL: must be a valid http:// or https:// URL.',
      })
    }

    if (data.API_DOCS_SERVER_URL && !isValidHttpUrl(data.API_DOCS_SERVER_URL)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['API_DOCS_SERVER_URL'],
        message: 'Invalid API_DOCS_SERVER_URL: must be a valid http:// or https:// URL.',
      })
    }

    if (data.FRONTEND_URL) {
      const origins = data.FRONTEND_URL.split(',')
        .map((o) => o.trim())
        .filter(Boolean)
      for (const origin of origins) {
        if (!isValidHttpUrl(origin)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['FRONTEND_URL'],
            message: 'Invalid FRONTEND_URL: every comma-separated origin must be a valid http:// or https:// URL.',
          })
          break
        }
      }
    }

    // 5. All-or-nothing Cloudinary validation
    const cloudinaryFields = [
      data.CLOUDINARY_CLOUD_NAME,
      data.CLOUDINARY_API_KEY,
      data.CLOUDINARY_API_SECRET,
    ]
    const providedCloudinaryCount = cloudinaryFields.filter(Boolean).length
    if (providedCloudinaryCount > 0 && providedCloudinaryCount < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CLOUDINARY_CLOUD_NAME'],
        message:
          'Incomplete Cloudinary configuration: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET must all be set together.',
      })
    }
  })

/**
 * Validate environment configuration using Zod.
 * Throws actionable diagnostics without ever echoing secret values.
 */
export function validateEnv(rawEnv = process.env) {
  const input = {
    NODE_ENV: rawEnv.NODE_ENV || 'development',
    PORT: rawEnv.PORT !== undefined && rawEnv.PORT !== '' ? rawEnv.PORT : 5000,
    MONGODB_URI: rawEnv.MONGODB_URI || '',
    JWT_SECRET: rawEnv.JWT_SECRET || '',
    JWT_REFRESH_SECRET: rawEnv.JWT_REFRESH_SECRET || '',
    JWT_EXPIRES_IN: rawEnv.JWT_EXPIRES_IN || '7d',
    JWT_ACCESS_EXPIRES_IN: rawEnv.JWT_ACCESS_EXPIRES_IN || '15m',
    FRONTEND_URL: rawEnv.FRONTEND_URL || '',
    CLIENT_URL: rawEnv.CLIENT_URL || '',
    API_DOCS_SERVER_URL: rawEnv.API_DOCS_SERVER_URL || '',
    ENABLE_API_DOCS: rawEnv.ENABLE_API_DOCS || '',
    RESEND_API_KEY: rawEnv.RESEND_API_KEY || '',
    EMAIL_FROM: rawEnv.EMAIL_FROM || '',
    CLOUDINARY_CLOUD_NAME: rawEnv.CLOUDINARY_CLOUD_NAME || '',
    CLOUDINARY_API_KEY: rawEnv.CLOUDINARY_API_KEY || '',
    CLOUDINARY_API_SECRET: rawEnv.CLOUDINARY_API_SECRET || '',
    HEALTH_MAX_HEAP_MB:
      rawEnv.HEALTH_MAX_HEAP_MB !== undefined && rawEnv.HEALTH_MAX_HEAP_MB !== ''
        ? rawEnv.HEALTH_MAX_HEAP_MB
        : 512,
    INITIAL_ADMIN_EMAIL: rawEnv.INITIAL_ADMIN_EMAIL || '',
    INITIAL_ADMIN_PASSWORD: rawEnv.INITIAL_ADMIN_PASSWORD || '',
  }

  const parsed = envSchema.safeParse(input)
  if (!parsed.success) {
    const diagnostics = parsed.error.issues.map((issue) => {
      const key = issue.path.join('.') || 'ENV'
      return `- ${key}: ${issue.message}`
    })
    throw new Error(`ENVIRONMENT VALIDATION FAILED:\n${diagnostics.join('\n')}`)
  }

  const valid = parsed.data
  const isProd = valid.NODE_ENV === 'production'

  return {
    ...valid,
    JWT_SECRET: valid.JWT_SECRET || (isProd ? '' : DEV_FALLBACK_JWT_SECRET),
    FRONTEND_URL: valid.FRONTEND_URL || (isProd ? '' : 'http://localhost:5173'),
  }
}

export const env = validateEnv()
