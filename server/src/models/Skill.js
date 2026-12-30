import mongoose from 'mongoose'

export const SKILL_CATEGORIES = [
  'Frontend Development',
  'Backend Development',
  'Full Stack Development',
  'Programming Languages',
  'Databases',
  'Cloud Computing',
  'DevOps',
  'Data Science',
  'Artificial Intelligence',
  'Machine Learning',
  'Cybersecurity',
  'Mobile Development',
  'UI/UX Design',
  'Product Management',
  'Business and Analytics',
  'Testing and QA',
  'Soft Skills',
  'Other',
]

export const LEARNING_RESOURCE_TYPES = [
  'documentation',
  'course',
  'book',
  'article',
  'video',
  'tutorial',
  'certification',
  'other',
]

/**
 * Normalize a raw skill label or alias into a consistent lookup key.
 */
export function normalizeLookupKey(value) {
  if (!value || typeof value !== 'string') return ''
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Generate a stable, URL-safe slug from a canonical skill name.
 */
export function generateSkillSlug(name) {
  if (!name || typeof name !== 'string') return ''
  return name
    .trim()
    .toLowerCase()
    .replace(/\+\+/g, '-plus-plus')
    .replace(/c#/g, 'c-sharp')
    .replace(/f#/g, 'f-sharp')
    .replace(/\.net/g, 'dotnet')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const learningResourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
      validate: {
        validator: (val) => {
          try {
            const parsed = new URL(val)
            return parsed.protocol === 'https:' || parsed.protocol === 'http:'
          } catch {
            return false
          }
        },
        message: 'Learning resource URL must be a valid http or https URL.',
      },
    },
    provider: { type: String, trim: true, maxlength: 120, default: '' },
    resourceType: {
      type: String,
      enum: LEARNING_RESOURCE_TYPES,
      default: 'documentation',
    },
  },
  { _id: false }
)

const skillSchema = new mongoose.Schema(
  {
    canonicalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      unique: true,
    },
    canonicalNameLower: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 120,
      unique: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    category: {
      type: String,
      required: true,
      enum: SKILL_CATEGORIES,
      default: 'Other',
    },
    aliases: {
      type: [String],
      default: [],
    },
    aliasesNormalized: {
      type: [String],
      default: [],
    },
    parentSkillSlug: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    relatedSlugs: {
      type: [String],
      default: [],
    },
    learningResources: {
      type: [learningResourceSchema],
      default: [],
    },
    demandScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 50,
    },
    learningTips: {
      type: String,
      trim: true,
      maxlength: 600,
      default: '',
    },
    estHours: {
      type: Number,
      min: 0,
      max: 2000,
      default: 10,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    collection: 'skills',
  }
)

// Normalize derived lookup fields automatically before validation
skillSchema.pre('validate', function () {
  if (this.canonicalName) {
    this.canonicalName = this.canonicalName.trim()
    this.canonicalNameLower = normalizeLookupKey(this.canonicalName)
  }

  if (!this.slug && this.canonicalName) {
    this.slug = generateSkillSlug(this.canonicalName)
  } else if (this.slug) {
    this.slug = this.slug.trim().toLowerCase()
  }

  if (Array.isArray(this.aliases)) {
    const seen = new Set()
    const dedupedAliases = []
    const normalized = []
    for (const raw of this.aliases) {
      if (typeof raw !== 'string') continue
      const trimmed = raw.trim()
      const norm = normalizeLookupKey(trimmed)
      if (!norm || norm === this.canonicalNameLower || seen.has(norm)) continue
      seen.add(norm)
      dedupedAliases.push(trimmed)
      normalized.push(norm)
    }
    this.aliases = dedupedAliases
    this.aliasesNormalized = normalized
  }

  if (this.parentSkillSlug === '' || this.parentSkillSlug === undefined) {
    this.parentSkillSlug = null
  } else if (typeof this.parentSkillSlug === 'string') {
    this.parentSkillSlug = this.parentSkillSlug.trim().toLowerCase()
  }

  if (Array.isArray(this.relatedSlugs)) {
    this.relatedSlugs = Array.from(
      new Set(
        this.relatedSlugs
          .filter((s) => typeof s === 'string' && s.trim())
          .map((s) => s.trim().toLowerCase())
          .filter((s) => s !== this.slug)
      )
    )
  }
})

// Indexes for fast lookup, category filtering, hierarchy traversal, and text search
skillSchema.index({ category: 1, isActive: 1 })
skillSchema.index({ aliases: 1 })
skillSchema.index({ aliasesNormalized: 1 })
skillSchema.index({ parentSkillSlug: 1 })
skillSchema.index({ canonicalName: 'text', aliases: 'text' }, { name: 'skill_text_idx' })

export const Skill = mongoose.models.Skill || mongoose.model('Skill', skillSchema)
