import { Skill, generateSkillSlug, normalizeLookupKey } from '../models/Skill.js'
import { isDatabaseConnected } from '../config/database.js'
import { CURATED_SKILLS_DATASET } from '../db/skillsData/index.js'

/**
 * Conservative Fuzzy Matching Configuration:
 * - Minimum query length: 4 characters (prevents false positives on short tokens like "Go", "C", "R", "SQL")
 * - Max Damerau-Levenshtein edit distance: 1 for 4–6 chars, 2 for 7+ chars
 * - Minimum normalized similarity: 0.78
 * - Ambiguity margin: top match must beat runner-up similarity by >= 0.08 to auto-resolve
 */
export const FUZZY_CONFIG = Object.freeze({
  minQueryLength: 4,
  shortTokenMaxLength: 6,
  shortTokenMaxDistance: 1,
  longTokenMaxDistance: 2,
  minSimilarity: 0.78,
  unambiguousMargin: 0.08,
  cacheTtlMs: 10 * 60 * 1000, // 10 minutes soft TTL
})

// In-memory O(1) taxonomy cache
let cacheState = {
  initialized: false,
  source: 'uninitialized', // 'mongodb' | 'fallback_seed' | 'uninitialized'
  loadedAt: 0,
  bySlug: new Map(),
  byCanonicalLower: new Map(),
  byAliasNormalized: new Map(),
  childrenByParentSlug: new Map(),
  activeSkills: [],
}

let inFlightLoad = null

function toPublicSkill(doc) {
  if (!doc) return null
  return {
    id: doc._id ? String(doc._id) : doc.id || `seed_${doc.slug}`,
    canonicalName: doc.canonicalName,
    canonicalNameLower: doc.canonicalNameLower || normalizeLookupKey(doc.canonicalName),
    slug: doc.slug,
    category: doc.category || 'Other',
    aliases: Array.isArray(doc.aliases) ? doc.aliases : [],
    aliasesNormalized: Array.isArray(doc.aliasesNormalized)
      ? doc.aliasesNormalized
      : (doc.aliases || []).map(normalizeLookupKey).filter(Boolean),
    parentSkillSlug: doc.parentSkillSlug || null,
    relatedSlugs: Array.isArray(doc.relatedSlugs) ? doc.relatedSlugs : [],
    learningResources: Array.isArray(doc.learningResources) ? doc.learningResources : [],
    demandScore: typeof doc.demandScore === 'number' ? doc.demandScore : 50,
    learningTips: doc.learningTips || '',
    estHours: typeof doc.estHours === 'number' ? doc.estHours : 10,
    isActive: doc.isActive !== false,
  }
}

function buildCacheMaps(records, source) {
  const bySlug = new Map()
  const byCanonicalLower = new Map()
  const byAliasNormalized = new Map()
  const childrenByParentSlug = new Map()
  const activeSkills = []

  for (const raw of records) {
    const skill = toPublicSkill(raw)
    if (!skill || !skill.slug || !skill.isActive) continue

    activeSkills.push(skill)
    bySlug.set(skill.slug, skill)
    byCanonicalLower.set(skill.canonicalNameLower, skill)

    for (const normAlias of skill.aliasesNormalized) {
      if (!byAliasNormalized.has(normAlias)) {
        byAliasNormalized.set(normAlias, skill)
      }
      // Also index punctuation-stripped alias variant if non-colliding
      const stripped = normAlias.replace(/[.\-_/]+/g, ' ').replace(/\s+/g, ' ').trim()
      if (stripped && stripped !== normAlias && !byAliasNormalized.has(stripped) && !byCanonicalLower.has(stripped)) {
        byAliasNormalized.set(stripped, skill)
      }
    }

    if (skill.parentSkillSlug) {
      if (!childrenByParentSlug.has(skill.parentSkillSlug)) {
        childrenByParentSlug.set(skill.parentSkillSlug, [])
      }
      childrenByParentSlug.get(skill.parentSkillSlug).push(skill)
    }
  }

  activeSkills.sort((a, b) => b.demandScore - a.demandScore || a.canonicalName.localeCompare(b.canonicalName))

  cacheState = {
    initialized: true,
    source,
    loadedAt: Date.now(),
    bySlug,
    byCanonicalLower,
    byAliasNormalized,
    childrenByParentSlug,
    activeSkills,
  }

  return cacheState
}

/**
 * Initialize or refresh the O(1) in-memory taxonomy cache from MongoDB.
 * Falls back safely to the curated seed dataset only when MongoDB is not connected
 * (e.g., isolated unit tests or non-production offline mode).
 */
export async function initializeTaxonomyCache({ force = false, allowEmpty = false } = {}) {
  const now = Date.now()
  if (
    !force &&
    cacheState.initialized &&
    now - cacheState.loadedAt < FUZZY_CONFIG.cacheTtlMs &&
    (cacheState.source === 'mongodb' || !isDatabaseConnected())
  ) {
    return cacheState
  }

  if (inFlightLoad && !force) {
    return inFlightLoad
  }

  inFlightLoad = (async () => {
    try {
      if (isDatabaseConnected()) {
        const docs = await Skill.find({ isActive: true }).lean()
        if (docs.length > 0 || allowEmpty || process.env.NODE_ENV === 'production') {
          return buildCacheMaps(docs, 'mongodb')
        }
        return buildCacheMaps(CURATED_SKILLS_DATASET, 'fallback_seed')
      }
      return buildCacheMaps(CURATED_SKILLS_DATASET, 'fallback_seed')
    } catch {
      if (!cacheState.initialized) {
        return buildCacheMaps(CURATED_SKILLS_DATASET, 'fallback_seed')
      }
      return cacheState
    } finally {
      inFlightLoad = null
    }
  })()

  return inFlightLoad
}

export async function refreshTaxonomyCache() {
  return initializeTaxonomyCache({ force: true, allowEmpty: true })
}

export function invalidateTaxonomyCache() {
  cacheState = {
    initialized: false,
    source: 'uninitialized',
    loadedAt: 0,
    bySlug: new Map(),
    byCanonicalLower: new Map(),
    byAliasNormalized: new Map(),
    childrenByParentSlug: new Map(),
    activeSkills: [],
  }
}

export function getTaxonomyCacheStats() {
  return {
    initialized: cacheState.initialized,
    source: cacheState.source,
    loadedAt: cacheState.loadedAt,
    activeCount: cacheState.activeSkills.length,
    aliasCount: cacheState.byAliasNormalized.size,
  }
}

/**
 * Ensure synchronous callers have at least an initialized cache (using fallback_seed if
 * called before async DB bootstrap in pure unit tests).
 */
function ensureSyncCache() {
  if (!cacheState.initialized) {
    buildCacheMaps(CURATED_SKILLS_DATASET, 'fallback_seed')
  }
  return cacheState
}

/**
 * Normalize whitespace and casing for lookup purposes.
 */
export function normalizeSkillName(input) {
  return normalizeLookupKey(input)
}

/**
 * Damerau-Levenshtein edit distance (treats adjacent transpositions as cost 1).
 */
export function damerauLevenshtein(a, b) {
  const s = a || ''
  const t = b || ''
  const m = s.length
  const n = t.length
  if (m === 0) return n
  if (n === 0) return m

  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i += 1) d[i][0] = i
  for (let j = 0; j <= n; j += 1) d[0][j] = j

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1
      let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1)
      }
      d[i][j] = val
    }
  }
  return d[m][n]
}

/**
 * Find conservative fuzzy match candidates for a normalized query.
 */
function findFuzzyCandidates(normalizedQuery, cache, limit = 5) {
  if (!normalizedQuery || normalizedQuery.length < FUZZY_CONFIG.minQueryLength) {
    return []
  }

  const maxDist =
    normalizedQuery.length <= FUZZY_CONFIG.shortTokenMaxLength
      ? FUZZY_CONFIG.shortTokenMaxDistance
      : FUZZY_CONFIG.longTokenMaxDistance

  const scored = []

  for (const skill of cache.activeSkills) {
    const targets = [skill.canonicalNameLower, ...skill.aliasesNormalized]
    let bestScore = 0
    let bestDist = Infinity

    for (const target of targets) {
      if (!target || target.length < FUZZY_CONFIG.minQueryLength) continue
      if (Math.abs(target.length - normalizedQuery.length) > maxDist) continue

      const dist = damerauLevenshtein(normalizedQuery, target)
      if (dist > maxDist) continue

      const maxLen = Math.max(normalizedQuery.length, target.length)
      const similarity = 1 - dist / maxLen
      if (similarity >= FUZZY_CONFIG.minSimilarity && similarity > bestScore) {
        bestScore = similarity
        bestDist = dist
      }
    }

    if (bestScore > 0) {
      scored.push({
        skill,
        similarity: Number(bestScore.toFixed(4)),
        distance: bestDist,
      })
    }
  }

  scored.sort(
    (a, b) =>
      b.similarity - a.similarity ||
      a.distance - b.distance ||
      b.skill.demandScore - a.skill.demandScore
  )

  return scored.slice(0, limit)
}

/**
 * Synchronous O(1) resolution against the warm taxonomy cache.
 * Resolution order:
 * 1. Exact canonical name
 * 2. Exact normalized alias
 * 3. Exact slug
 * 4. Conservative fuzzy matching for unambiguous minor typos
 * 5. Unknown-skill passthrough
 */
export function resolveSkillSync(input, { allowFuzzy = true } = {}) {
  const rawName = typeof input === 'string' ? input.trim() : ''
  if (!rawName) {
    return {
      matched: false,
      matchType: 'empty',
      isFuzzySuggestion: false,
      rawName: '',
      canonicalName: '',
      skill: null,
      suggestions: [],
    }
  }

  const cache = ensureSyncCache()
  const norm = normalizeLookupKey(rawName)
  const slugCandidate = generateSkillSlug(rawName)
  const stripped = norm.replace(/[.\-_/]+/g, ' ').replace(/\s+/g, ' ').trim()

  // 1. Exact canonical name
  if (cache.byCanonicalLower.has(norm)) {
    const skill = cache.byCanonicalLower.get(norm)
    return {
      matched: true,
      matchType: 'canonical',
      isFuzzySuggestion: false,
      rawName,
      canonicalName: skill.canonicalName,
      skill,
      suggestions: [],
    }
  }

  // 2. Exact normalized alias (including punctuation-normalized variant)
  const aliasHit = cache.byAliasNormalized.get(norm) || cache.byAliasNormalized.get(stripped)
  if (aliasHit) {
    return {
      matched: true,
      matchType: 'alias',
      isFuzzySuggestion: false,
      rawName,
      canonicalName: aliasHit.canonicalName,
      skill: aliasHit,
      suggestions: [],
    }
  }

  // 3. Exact slug
  if (slugCandidate && cache.bySlug.has(slugCandidate)) {
    const skill = cache.bySlug.get(slugCandidate)
    return {
      matched: true,
      matchType: 'slug',
      isFuzzySuggestion: false,
      rawName,
      canonicalName: skill.canonicalName,
      skill,
      suggestions: [],
    }
  }

  // 4. Conservative fuzzy matching for minor typos
  if (allowFuzzy) {
    const candidates = findFuzzyCandidates(norm, cache, 3)
    if (candidates.length > 0) {
      const top = candidates[0]
      const second = candidates[1]
      const isAmbiguous =
        Boolean(second) && top.similarity - second.similarity < FUZZY_CONFIG.unambiguousMargin

      if (isAmbiguous) {
        // Do NOT silently replace ambiguous input — return suggestions for user confirmation
        return {
          matched: false,
          matchType: 'ambiguous',
          isFuzzySuggestion: true,
          rawName,
          canonicalName: rawName,
          skill: null,
          suggestions: candidates.map((c) => ({
            ...c.skill,
            similarity: c.similarity,
            matchType: 'fuzzy',
          })),
        }
      }

      return {
        matched: true,
        matchType: 'fuzzy',
        isFuzzySuggestion: true,
        rawName,
        canonicalName: top.skill.canonicalName,
        skill: top.skill,
        suggestions: candidates.map((c) => ({
          ...c.skill,
          similarity: c.similarity,
          matchType: 'fuzzy',
        })),
      }
    }
  }

  // 5. Unknown-skill passthrough
  return {
    matched: false,
    matchType: 'unknown',
    isFuzzySuggestion: false,
    rawName,
    canonicalName: rawName,
    skill: null,
    suggestions: [],
  }
}

/**
 * Retrieve an active canonical skill by slug.
 */
export async function getSkillBySlug(slug) {
  await initializeTaxonomyCache()
  const key = String(slug || '').trim().toLowerCase()
  if (!key) return null
  return cacheState.bySlug.get(key) || null
}

/**
 * Resolve a user-provided skill string to a canonical taxonomy record.
 */
export async function resolveSkill(input, options = {}) {
  await initializeTaxonomyCache()
  return resolveSkillSync(input, options)
}

/**
 * Batch-normalize an array of skill inputs (strings or objects with provenance/verification)
 * without N+1 database queries. Deduplicates resolved canonical skills while preserving
 * raw input values and provenance metadata.
 */
export async function normalizeSkills(inputs = [], options = {}) {
  await initializeTaxonomyCache()
  return normalizeSkillsSync(inputs, options)
}

export function normalizeSkillsSync(inputs = [], { allowFuzzy = false } = {}) {
  const list = Array.isArray(inputs) ? inputs : []
  const merged = new Map()

  for (const item of list) {
    const isObj = item && typeof item === 'object'
    const rawName = isObj ? String(item.rawName || item.canonicalName || '').trim() : String(item || '').trim()
    if (!rawName) continue

    const resolved = resolveSkillSync(rawName, { allowFuzzy })
    const dedupeKey = resolved.skill
      ? `slug:${resolved.skill.slug}`
      : `raw:${normalizeLookupKey(rawName)}`

    const entrySource = isObj && item.source ? item.source : 'manual'
    const entrySources =
      isObj && Array.isArray(item.sources) && item.sources.length > 0
        ? item.sources
        : [entrySource]
    const entryVerified = isObj ? Boolean(item.verified) : true

    if (!merged.has(dedupeKey)) {
      merged.set(dedupeKey, {
        skillId: resolved.skill ? resolved.skill.id : null,
        slug: resolved.skill ? resolved.skill.slug : null,
        rawName,
        canonicalName: resolved.skill ? resolved.skill.canonicalName : rawName,
        category: resolved.skill ? resolved.skill.category : 'Other',
        matchType: resolved.matchType,
        matched: resolved.matched,
        isFuzzySuggestion: resolved.isFuzzySuggestion,
        source: entrySource,
        sources: Array.from(new Set(entrySources)),
        verified: entryVerified,
        proficiency: isObj && item.proficiency ? item.proficiency : 'unknown',
      })
    } else {
      const existing = merged.get(dedupeKey)
      const combinedSources = Array.from(new Set([...existing.sources, ...entrySources]))
      existing.sources = combinedSources
      if (combinedSources.includes('manual')) {
        existing.source = 'manual'
      }
      existing.verified = Boolean(existing.verified || entryVerified)
      if (existing.proficiency === 'unknown' && isObj && item.proficiency && item.proficiency !== 'unknown') {
        existing.proficiency = item.proficiency
      }
    }
  }

  return Array.from(merged.values())
}

/**
 * Search active taxonomy skills with sub-30ms in-memory ranking:
 * Exact canonical -> Prefix canonical -> Exact alias -> Prefix/Substring -> Conservative fuzzy suggestion
 */
export async function searchSkills(
  query = '',
  { category = '', page = 1, limit = 15, activeOnly = true } = {}
) {
  await initializeTaxonomyCache()

  const safePage = Math.max(1, Number.parseInt(page, 10) || 1)
  const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 15))
  const normQuery = normalizeLookupKey(query)
  const trimmedCategory = String(category || '').trim()

  // Admin inactive queries hit MongoDB directly with pagination
  if (!activeOnly && isDatabaseConnected()) {
    const filter = {}
    if (trimmedCategory && trimmedCategory !== 'all') {
      filter.category = trimmedCategory
    }
    if (normQuery) {
      const escaped = normQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      filter.$or = [
        { canonicalNameLower: { $regex: escaped, $options: 'i' } },
        { aliasesNormalized: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } },
      ]
    }
    const total = await Skill.countDocuments(filter)
    const docs = await Skill.find(filter)
      .sort({ isActive: -1, demandScore: -1, canonicalName: 1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean()

    return {
      skills: docs.map((d) => ({ ...toPublicSkill(d), matchType: normQuery ? 'search' : 'browse' })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    }
  }

  let pool = cacheState.activeSkills
  if (trimmedCategory && trimmedCategory !== 'all') {
    pool = pool.filter((s) => s.category.toLowerCase() === trimmedCategory.toLowerCase())
  }

  if (!normQuery) {
    const total = pool.length
    const start = (safePage - 1) * safeLimit
    const slice = pool.slice(start, start + safeLimit).map((skill) => ({
      ...skill,
      matchType: 'popular',
      isFuzzySuggestion: false,
    }))
    return {
      skills: slice,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    }
  }

  const ranked = []
  const seenSlugs = new Set()

  for (const skill of pool) {
    let rank = null
    let matchType = null

    if (skill.canonicalNameLower === normQuery) {
      rank = 1000
      matchType = 'exact'
    } else if (skill.aliasesNormalized.includes(normQuery)) {
      rank = 900
      matchType = 'alias'
    } else if (skill.slug === normQuery) {
      rank = 850
      matchType = 'slug'
    } else if (skill.canonicalNameLower.startsWith(normQuery)) {
      rank = 750
      matchType = 'prefix'
    } else if (skill.aliasesNormalized.some((a) => a.startsWith(normQuery))) {
      rank = 700
      matchType = 'alias_prefix'
    } else if (skill.canonicalNameLower.includes(normQuery)) {
      rank = 600
      matchType = 'substring'
    } else if (skill.aliasesNormalized.some((a) => a.includes(normQuery))) {
      rank = 550
      matchType = 'alias_substring'
    }

    if (rank !== null) {
      seenSlugs.add(skill.slug)
      ranked.push({
        skill,
        score: rank + skill.demandScore * 0.1,
        matchType,
        isFuzzySuggestion: false,
      })
    }
  }

  // Add conservative fuzzy suggestions if exact/prefix/substring results are sparse
  if (ranked.length < 3 && normQuery.length >= FUZZY_CONFIG.minQueryLength) {
    const fuzzyPoolCache = { activeSkills: pool }
    const fuzzyHits = findFuzzyCandidates(normQuery, fuzzyPoolCache, 5)
    for (const hit of fuzzyHits) {
      if (seenSlugs.has(hit.skill.slug)) continue
      seenSlugs.add(hit.skill.slug)
      ranked.push({
        skill: hit.skill,
        score: 300 + hit.similarity * 100,
        matchType: 'fuzzy',
        isFuzzySuggestion: true,
        similarity: hit.similarity,
      })
    }
  }

  ranked.sort((a, b) => b.score - a.score || a.skill.canonicalName.localeCompare(b.skill.canonicalName))

  const total = ranked.length
  const start = (safePage - 1) * safeLimit
  const paged = ranked.slice(start, start + safeLimit).map((item) => ({
    ...item.skill,
    matchType: item.matchType,
    isFuzzySuggestion: item.isFuzzySuggestion,
    ...(item.similarity !== undefined ? { similarity: item.similarity } : {}),
  }))

  return {
    skills: paged,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  }
}

/**
 * Retrieve parent, ancestor chain, and direct children of a skill with cycle protection.
 */
export async function getSkillHierarchy(slug) {
  await initializeTaxonomyCache()
  return getSkillHierarchySync(slug)
}

export function getSkillHierarchySync(slug) {
  const cache = ensureSyncCache()
  const key = String(slug || '').trim().toLowerCase()
  const skill = cache.bySlug.get(key) || null
  if (!skill) {
    return { skill: null, parent: null, ancestors: [], children: [] }
  }

  const ancestors = []
  const visited = new Set([skill.slug])
  let currentParentSlug = skill.parentSkillSlug

  while (currentParentSlug && !visited.has(currentParentSlug)) {
    visited.add(currentParentSlug)
    const parentDoc = cache.bySlug.get(currentParentSlug)
    if (!parentDoc) break
    ancestors.push(parentDoc)
    currentParentSlug = parentDoc.parentSkillSlug
  }

  const children = (cache.childrenByParentSlug.get(skill.slug) || []).slice()

  return {
    skill,
    parent: ancestors[0] || null,
    ancestors,
    children,
  }
}

/**
 * Retrieve related active technologies via `relatedSlugs`.
 */
export async function getRelatedSkills(slug) {
  await initializeTaxonomyCache()
  return getRelatedSkillsSync(slug)
}

export function getRelatedSkillsSync(slug) {
  const cache = ensureSyncCache()
  const key = String(slug || '').trim().toLowerCase()
  const skill = cache.bySlug.get(key)
  if (!skill) return []

  const results = []
  for (const relSlug of skill.relatedSlugs || []) {
    const rel = cache.bySlug.get(relSlug)
    if (rel) results.push(rel)
  }
  return results
}

/**
 * Calculate taxonomy-aware proximity score between two skills (Phase 2.3 & Phase 2.4 contract):
 * - 1.0: Exact canonical or alias match
 * - 0.6: Direct parent-child relationship
 * - 0.4: Related technology or shared-parent sibling relationship
 * - 0.0: No meaningful relationship
 */
export async function calculateSkillProximity(skillA, skillB) {
  await initializeTaxonomyCache()
  return calculateSkillProximitySync(skillA, skillB)
}

export function calculateSkillProximitySync(skillA, skillB) {
  const resA = resolveSkillSync(skillA, { allowFuzzy: false })
  const resB = resolveSkillSync(skillB, { allowFuzzy: false })

  const normA = normalizeLookupKey(skillA)
  const normB = normalizeLookupKey(skillB)

  if (!normA || !normB) {
    return {
      score: 0,
      reason: 'invalid_input',
      isIdentical: false,
      explanation: 'One or both skill inputs are empty.',
      skillA: resA.skill,
      skillB: resB.skill,
    }
  }

  // Exact match (both resolve to the same canonical slug, or identical unknown strings)
  if (
    (resA.skill && resB.skill && resA.skill.slug === resB.skill.slug) ||
    (!resA.skill && !resB.skill && normA === normB)
  ) {
    const label = resA.skill ? resA.skill.canonicalName : resA.rawName
    return {
      score: 1.0,
      reason: 'exact_match',
      isIdentical: true,
      explanation: `Exact canonical/alias match on "${label}".`,
      skillA: resA.skill,
      skillB: resB.skill,
    }
  }

  if (!resA.skill || !resB.skill) {
    return {
      score: 0,
      reason: 'no_relationship',
      isIdentical: false,
      explanation: 'No taxonomy relationship exists between these skills.',
      skillA: resA.skill,
      skillB: resB.skill,
    }
  }

  const a = resA.skill
  const b = resB.skill

  // Parent-child relationship (direct parent/child in either direction)
  if (a.parentSkillSlug === b.slug || b.parentSkillSlug === a.slug) {
    const child = a.parentSkillSlug === b.slug ? a : b
    const parent = child === a ? b : a
    return {
      score: 0.6,
      reason: 'parent_child',
      isIdentical: false,
      explanation: `"${child.canonicalName}" is a child skill of "${parent.canonicalName}".`,
      skillA: a,
      skillB: b,
    }
  }

  // Related technology link (either direction)
  if ((a.relatedSlugs || []).includes(b.slug) || (b.relatedSlugs || []).includes(a.slug)) {
    return {
      score: 0.4,
      reason: 'related_skill',
      isIdentical: false,
      explanation: `"${a.canonicalName}" and "${b.canonicalName}" are related technologies in the taxonomy.`,
      skillA: a,
      skillB: b,
    }
  }

  // Shared-parent sibling relationship
  if (a.parentSkillSlug && b.parentSkillSlug && a.parentSkillSlug === b.parentSkillSlug) {
    return {
      score: 0.4,
      reason: 'sibling_skill',
      isIdentical: false,
      explanation: `"${a.canonicalName}" and "${b.canonicalName}" share parent skill "${a.parentSkillSlug}".`,
      skillA: a,
      skillB: b,
    }
  }

  return {
    score: 0,
    reason: 'no_relationship',
    isIdentical: false,
    explanation: `No direct hierarchy or related-skill link between "${a.canonicalName}" and "${b.canonicalName}".`,
    skillA: a,
    skillB: b,
  }
}

/**
 * Validate that setting `parentSkillSlug` on `skillSlug` does not introduce a cycle.
 */
export async function wouldCreateHierarchyCycle(skillSlug, proposedParentSlug) {
  if (!proposedParentSlug) return false
  const targetSlug = String(skillSlug || '').trim().toLowerCase()
  let curr = String(proposedParentSlug).trim().toLowerCase()
  if (curr === targetSlug) return true

  const visited = new Set([targetSlug])
  while (curr) {
    if (visited.has(curr)) return true
    visited.add(curr)
    const doc = await Skill.findOne({ slug: curr }, { parentSkillSlug: 1 }).lean()
    curr = doc?.parentSkillSlug || null
  }
  return false
}
