import mongoose from 'mongoose'
import { Skill, SKILL_CATEGORIES, generateSkillSlug, normalizeLookupKey } from '../models/Skill.js'
import { StudentProfile } from '../models/StudentProfile.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'
import { runInTransaction } from '../utils/withTransaction.js'
import { auditLogger } from '../services/auditLogger.js'
import {
  searchSkills,
  refreshTaxonomyCache,
  wouldCreateHierarchyCycle,
} from '../services/skillTaxonomyService.js'

function formatSkillDto(doc) {
  if (!doc) return null
  return {
    id: String(doc._id || doc.id),
    canonicalName: doc.canonicalName,
    slug: doc.slug,
    category: doc.category,
    aliases: doc.aliases || [],
    parentSkillSlug: doc.parentSkillSlug || null,
    relatedSlugs: doc.relatedSlugs || [],
    learningResources: doc.learningResources || [],
    demandScore: doc.demandScore ?? 50,
    learningTips: doc.learningTips || '',
    estHours: doc.estHours ?? 10,
    isActive: doc.isActive !== false,
    ...(doc.matchType ? { matchType: doc.matchType } : {}),
    ...(doc.isFuzzySuggestion !== undefined ? { isFuzzySuggestion: doc.isFuzzySuggestion } : {}),
    ...(doc.similarity !== undefined ? { similarity: doc.similarity } : {}),
    ...(doc.createdAt ? { createdAt: doc.createdAt } : {}),
    ...(doc.updatedAt ? { updatedAt: doc.updatedAt } : {}),
  }
}

async function findSkillByIdOrSlug(idOrSlug, session = null) {
  const val = String(idOrSlug || '').trim()
  if (!val) return null
  const query = mongoose.Types.ObjectId.isValid(val)
    ? { $or: [{ _id: val }, { slug: val.toLowerCase() }] }
    : { slug: val.toLowerCase() }
  const q = Skill.findOne(query)
  if (session) q.session(session)
  return q
}

async function assertNoAliasOrCanonicalCollision({
  canonicalName,
  slug,
  aliases = [],
  excludeId = null,
}) {
  const canonicalLower = normalizeLookupKey(canonicalName)
  const normalizedAliases = Array.from(
    new Set(
      (aliases || [])
        .map((a) => normalizeLookupKey(a))
        .filter((a) => a && a !== canonicalLower)
    )
  )

  const excludeFilter = excludeId ? { _id: { $ne: excludeId } } : {}

  // Check canonicalNameLower or slug uniqueness
  const duplicate = await Skill.findOne({
    ...excludeFilter,
    $or: [{ canonicalNameLower: canonicalLower }, { slug }],
  }).lean()

  if (duplicate) {
    if (duplicate.slug === slug) {
      throw new AppError(`A skill with slug "${slug}" already exists.`, 409, 'DUPLICATE_SKILL_SLUG')
    }
    throw new AppError(
      `A skill with canonical name "${duplicate.canonicalName}" already exists.`,
      409,
      'DUPLICATE_SKILL_NAME'
    )
  }

  // Check if canonicalName collides with another skill's alias
  const canonicalHitsAlias = await Skill.findOne({
    ...excludeFilter,
    aliasesNormalized: canonicalLower,
  }).lean()

  if (canonicalHitsAlias) {
    throw new AppError(
      `Canonical name "${canonicalName}" collides with an existing alias on "${canonicalHitsAlias.canonicalName}".`,
      409,
      'SKILL_ALIAS_COLLISION'
    )
  }

  // Check if any alias collides with another skill's canonicalName or aliases
  if (normalizedAliases.length > 0) {
    const aliasCollision = await Skill.findOne({
      ...excludeFilter,
      $or: [
        { canonicalNameLower: { $in: normalizedAliases } },
        { aliasesNormalized: { $in: normalizedAliases } },
      ],
    }).lean()

    if (aliasCollision) {
      throw new AppError(
        `One or more aliases collide with existing skill "${aliasCollision.canonicalName}".`,
        409,
        'SKILL_ALIAS_COLLISION'
      )
    }
  }
}

async function assertValidRelationships({ slug, parentSkillSlug, relatedSlugs = [] }) {
  if (parentSkillSlug) {
    if (parentSkillSlug === slug) {
      throw new AppError('A skill cannot be its own parent.', 400, 'INVALID_PARENT_SKILL')
    }
    const parentDoc = await Skill.findOne({ slug: parentSkillSlug }).lean()
    if (!parentDoc) {
      throw new AppError(
        `Referenced parent skill "${parentSkillSlug}" does not exist.`,
        400,
        'INVALID_PARENT_SKILL'
      )
    }
    const cycle = await wouldCreateHierarchyCycle(slug, parentSkillSlug)
    if (cycle) {
      throw new AppError(
        `Setting parentSkillSlug to "${parentSkillSlug}" would create a cyclic hierarchy.`,
        400,
        'CYCLIC_SKILL_HIERARCHY'
      )
    }
  }

  const cleanRelated = Array.from(new Set((relatedSlugs || []).filter(Boolean)))
  if (cleanRelated.includes(slug)) {
    throw new AppError('A skill cannot reference itself in relatedSlugs.', 400, 'INVALID_RELATED_SKILL')
  }

  if (cleanRelated.length > 0) {
    const found = await Skill.find({ slug: { $in: cleanRelated } }, { slug: 1 }).lean()
    const foundSet = new Set(found.map((d) => d.slug))
    const missing = cleanRelated.filter((s) => !foundSet.has(s))
    if (missing.length > 0) {
      throw new AppError(
        `Referenced related skill(s) not found: ${missing.join(', ')}.`,
        400,
        'INVALID_RELATED_SKILL'
      )
    }
  }
}

/**
 * GET /api/skills/search?q=&category=&page=&limit=
 * Authenticated autocomplete & search across active canonical skills and aliases.
 */
export const searchSkillsHandler = asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (q.length > 80) {
    throw new AppError('Search query must be 80 characters or fewer.', 400, 'VALIDATION_ERROR')
  }

  const category = typeof req.query.category === 'string' ? req.query.category.trim() : ''
  if (category && category !== 'all' && !SKILL_CATEGORIES.includes(category)) {
    throw new AppError(`Invalid category filter "${category}".`, 400, 'VALIDATION_ERROR')
  }

  const page = Number.parseInt(req.query.page, 10) || 1
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 15))

  const result = await searchSkills(q, {
    category,
    page,
    limit,
    activeOnly: true,
  })

  return res.status(200).json({
    success: true,
    data: result.skills.map(formatSkillDto),
    pagination: result.pagination,
  })
})

/**
 * GET /api/admin/skills
 * Admin paginated listing of active and inactive skills.
 */
export const listAdminSkills = asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : ''
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all'
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20))

  const filter = {}
  if (category && category !== 'all') {
    filter.category = category
  }
  if (status === 'active') {
    filter.isActive = true
  } else if (status === 'inactive') {
    filter.isActive = false
  }
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    filter.$or = [
      { canonicalNameLower: { $regex: escaped, $options: 'i' } },
      { aliasesNormalized: { $regex: escaped, $options: 'i' } },
      { slug: { $regex: escaped, $options: 'i' } },
    ]
  }

  const [total, docs] = await Promise.all([
    Skill.countDocuments(filter),
    Skill.find(filter)
      .sort({ isActive: -1, demandScore: -1, canonicalName: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ])

  return res.status(200).json({
    success: true,
    data: docs.map(formatSkillDto),
    categories: SKILL_CATEGORIES,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  })
})

/**
 * POST /api/admin/skills
 * Create a new canonical skill in the taxonomy.
 */
export const createAdminSkill = asyncHandler(async (req, res) => {
  const payload = req.body
  const slug = payload.slug || generateSkillSlug(payload.canonicalName)
  if (!slug) {
    throw new AppError('Could not derive a valid slug from canonicalName.', 400, 'VALIDATION_ERROR')
  }

  await assertNoAliasOrCanonicalCollision({
    canonicalName: payload.canonicalName,
    slug,
    aliases: payload.aliases,
  })

  await assertValidRelationships({
    slug,
    parentSkillSlug: payload.parentSkillSlug || null,
    relatedSlugs: payload.relatedSlugs || [],
  })

  const created = await Skill.create({
    canonicalName: payload.canonicalName,
    slug,
    category: payload.category,
    aliases: payload.aliases || [],
    parentSkillSlug: payload.parentSkillSlug || null,
    relatedSlugs: payload.relatedSlugs || [],
    learningResources: payload.learningResources || [],
    demandScore: payload.demandScore ?? 50,
    learningTips: payload.learningTips || '',
    estHours: payload.estHours ?? 10,
    isActive: payload.isActive !== false,
  })

  await refreshTaxonomyCache()

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'SKILL_CREATED',
    targetType: 'skill',
    targetId: String(created._id),
    ipAddress: req.ip,
    metadata: { canonicalName: created.canonicalName, slug: created.slug, category: created.category },
  })

  return res.status(201).json({
    success: true,
    message: `Skill "${created.canonicalName}" created successfully.`,
    data: formatSkillDto(created.toObject()),
  })
})

/**
 * PUT /api/admin/skills/:id
 * Update an existing skill's metadata, aliases, hierarchy, or active status.
 */
export const updateAdminSkill = asyncHandler(async (req, res) => {
  const skill = await findSkillByIdOrSlug(req.params.id)
  if (!skill) {
    throw new AppError(`Skill "${req.params.id}" not found.`, 404, 'SKILL_NOT_FOUND')
  }

  const updates = req.body
  const nextCanonical = updates.canonicalName ?? skill.canonicalName
  const nextAliases = updates.aliases !== undefined ? updates.aliases : skill.aliases
  const nextParent =
    updates.parentSkillSlug !== undefined ? updates.parentSkillSlug : skill.parentSkillSlug
  const nextRelated =
    updates.relatedSlugs !== undefined ? updates.relatedSlugs : skill.relatedSlugs

  await assertNoAliasOrCanonicalCollision({
    canonicalName: nextCanonical,
    slug: skill.slug,
    aliases: nextAliases,
    excludeId: skill._id,
  })

  await assertValidRelationships({
    slug: skill.slug,
    parentSkillSlug: nextParent,
    relatedSlugs: nextRelated,
  })

  const allowedFields = [
    'canonicalName',
    'category',
    'aliases',
    'parentSkillSlug',
    'relatedSlugs',
    'learningResources',
    'demandScore',
    'learningTips',
    'estHours',
    'isActive',
  ]

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      skill[field] = updates[field]
    }
  }

  await skill.save()
  await refreshTaxonomyCache()

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'SKILL_UPDATED',
    targetType: 'skill',
    targetId: String(skill._id),
    ipAddress: req.ip,
    metadata: {
      canonicalName: skill.canonicalName,
      slug: skill.slug,
      updatedFields: Object.keys(updates),
    },
  })

  return res.status(200).json({
    success: true,
    message: `Skill "${skill.canonicalName}" updated successfully.`,
    data: formatSkillDto(skill.toObject()),
  })
})

/**
 * POST /api/admin/skills/merge
 * Explicitly merge an obsolete duplicate skill into an existing canonical skill:
 * - Merges aliases & relatedSlugs without duplicates
 * - Rewires child/related references across other Skill records
 * - Migrates StudentProfile.normalizedSkills references without deleting history
 * - Deactivates the obsolete source skill instead of hard-deleting it
 * - Refreshes taxonomy cache and logs an AuditLog entry
 */
export const mergeAdminSkills = asyncHandler(async (req, res) => {
  const { sourceSkillId, targetSkillId } = req.body

  const mergeResult = await runInTransaction(async (session) => {
    const source = await findSkillByIdOrSlug(sourceSkillId, session)
    const target = await findSkillByIdOrSlug(targetSkillId, session)

    if (!source) {
      throw new AppError(`Source skill "${sourceSkillId}" not found.`, 404, 'SKILL_NOT_FOUND')
    }
    if (!target) {
      throw new AppError(`Target skill "${targetSkillId}" not found.`, 404, 'SKILL_NOT_FOUND')
    }
    if (String(source._id) === String(target._id)) {
      throw new AppError('Cannot merge a skill into itself.', 400, 'INVALID_MERGE')
    }
    if (!target.isActive) {
      throw new AppError(
        `Target skill "${target.canonicalName}" must be active to receive a merge.`,
        400,
        'INACTIVE_TARGET_SKILL'
      )
    }

    // 1. Collect merged aliases (target aliases + source canonicalName + source aliases)
    const mergedAliases = Array.from(
      new Set([...(target.aliases || []), source.canonicalName, ...(source.aliases || [])])
    )
    const mergedRelated = Array.from(
      new Set(
        [...(target.relatedSlugs || []), ...(source.relatedSlugs || [])].filter(
          (s) => s !== target.slug && s !== source.slug
        )
      )
    )

    // 2. Deactivate source first and clear its aliases so unique/collision invariants stay clean
    const sourceCanonicalName = source.canonicalName
    const sourceSlug = source.slug
    const sourceIdStr = String(source._id)

    source.isActive = false
    source.aliases = []
    source.aliasesNormalized = []
    source.parentSkillSlug = null
    source.relatedSlugs = []
    await source.save({ session })

    // 3. Update target skill
    target.aliases = mergedAliases
    target.relatedSlugs = mergedRelated
    if (target.parentSkillSlug === sourceSlug) {
      target.parentSkillSlug = null
    }
    await target.save({ session })

    // 4. Rewire children & related references on other Skill records
    const rewireChildrenOpts = session ? { session } : {}
    await Skill.updateMany(
      { parentSkillSlug: sourceSlug, _id: { $ne: target._id } },
      { $set: { parentSkillSlug: target.slug } },
      rewireChildrenOpts
    )

    await Skill.updateMany(
      { relatedSlugs: sourceSlug, _id: { $ne: target._id } },
      { $addToSet: { relatedSlugs: target.slug } },
      rewireChildrenOpts
    )
    await Skill.updateMany(
      { relatedSlugs: sourceSlug },
      { $pull: { relatedSlugs: sourceSlug } },
      rewireChildrenOpts
    )

    // 5. Preserve historical StudentProfile references by updating to target canonical skill
    const affectedProfiles = await StudentProfile.find(
      {
        $or: [
          { 'normalizedSkills.skillId': sourceIdStr },
          { 'normalizedSkills.slug': sourceSlug },
          { 'normalizedSkills.canonicalName': sourceCanonicalName },
        ],
      },
      null,
      rewireChildrenOpts
    )

    let updatedProfilesCount = 0
    for (const prof of affectedProfiles) {
      let changed = false
      const seenCanonical = new Set()
      const nextNormalized = []

      for (const ns of prof.normalizedSkills || []) {
        const isSourceRef =
          ns.skillId === sourceIdStr ||
          ns.slug === sourceSlug ||
          normalizeLookupKey(ns.canonicalName) === normalizeLookupKey(sourceCanonicalName)

        const mapped = isSourceRef
          ? {
              ...ns.toObject(),
              skillId: String(target._id),
              slug: target.slug,
              canonicalName: target.canonicalName,
              category: target.category,
            }
          : ns.toObject()

        if (isSourceRef) changed = true

        const key = normalizeLookupKey(mapped.canonicalName)
        if (!seenCanonical.has(key)) {
          seenCanonical.add(key)
          nextNormalized.push(mapped)
        } else {
          // Merge verified/sources into already-present target entry
          const existing = nextNormalized.find((x) => normalizeLookupKey(x.canonicalName) === key)
          if (existing) {
            existing.verified = Boolean(existing.verified || mapped.verified)
            existing.sources = Array.from(new Set([...(existing.sources || []), ...(mapped.sources || [])]))
          }
        }
      }

      if (changed) {
        prof.normalizedSkills = nextNormalized
        prof.skills = nextNormalized.map((x) => x.canonicalName)
        await prof.save({ session })
        updatedProfilesCount += 1
      }
    }

    return {
      target: formatSkillDto(target.toObject()),
      deactivatedSource: {
        id: sourceIdStr,
        canonicalName: sourceCanonicalName,
        slug: sourceSlug,
        isActive: false,
      },
      updatedProfilesCount,
    }
  })

  await refreshTaxonomyCache()

  await auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'SKILL_MERGED',
    targetType: 'skill',
    targetId: mergeResult.target.id,
    ipAddress: req.ip,
    metadata: {
      sourceSkillId: mergeResult.deactivatedSource.id,
      sourceSlug: mergeResult.deactivatedSource.slug,
      targetSlug: mergeResult.target.slug,
      updatedProfilesCount: mergeResult.updatedProfilesCount,
    },
  })

  return res.status(200).json({
    success: true,
    message: `Merged "${mergeResult.deactivatedSource.canonicalName}" into "${mergeResult.target.canonicalName}".`,
    data: mergeResult,
  })
})
