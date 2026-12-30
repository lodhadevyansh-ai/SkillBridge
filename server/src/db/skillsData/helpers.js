import { generateSkillSlug, normalizeLookupKey } from '../../models/Skill.js'

/**
 * Initial Demand Score Convention (static curated baseline, NOT live labor-market telemetry):
 * - 85–95: Core industry-standard foundation skills broadly required across roles
 * - 70–84: High-demand specialized production technologies & practices
 * - 55–69: Established domain skills used across specific stacks or industries
 * - 40–54: Specialized, niche, or emerging skills
 */
export function buildSkill(
  canonicalName,
  category,
  {
    slug = null,
    aliases = [],
    parent = null,
    related = [],
    demand = 65,
    hours = 12,
    tips = '',
  } = {}
) {
  const finalSlug = slug || generateSkillSlug(canonicalName)
  const canonicalLower = normalizeLookupKey(canonicalName)
  const seen = new Set([canonicalLower])
  const cleanAliases = []
  const aliasesNormalized = []

  for (const alias of aliases) {
    if (typeof alias !== 'string') continue
    const trimmed = alias.trim()
    const norm = normalizeLookupKey(trimmed)
    if (!norm || seen.has(norm)) continue
    seen.add(norm)
    cleanAliases.push(trimmed)
    aliasesNormalized.push(norm)
  }

  return {
    canonicalName: canonicalName.trim(),
    canonicalNameLower: canonicalLower,
    slug: finalSlug,
    category,
    aliases: cleanAliases,
    aliasesNormalized,
    parentSkillSlug: parent || null,
    relatedSlugs: Array.from(new Set((related || []).filter((r) => r && r !== finalSlug))),
    learningResources: [],
    demandScore: Math.max(0, Math.min(100, Math.round(demand))),
    learningTips:
      tips ||
      `Build practical fluency in ${canonicalName.trim()} through documentation, real-world exercises, and a portfolio project.`,
    estHours: Math.max(0, Math.round(hours)),
    isActive: true,
  }
}
