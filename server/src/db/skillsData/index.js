import { SKILL_CATEGORIES, normalizeLookupKey } from '../../models/Skill.js'
import { languagesAndCoreSkills } from './languagesAndCore.js'
import { frontendMobileDesignSkills } from './frontendMobileDesign.js'
import { backendAndDatabasesSkills } from './backendAndDatabases.js'
import { cloudDevopsSecuritySkills } from './cloudDevopsSecurity.js'
import { dataAiMlSkills } from './dataAiMl.js'
import { qaProductSoftSkills } from './qaProductSoft.js'

export const CURATED_SKILLS_DATASET = [
  ...languagesAndCoreSkills,
  ...frontendMobileDesignSkills,
  ...backendAndDatabasesSkills,
  ...cloudDevopsSecuritySkills,
  ...dataAiMlSkills,
  ...qaProductSoftSkills,
]

/**
 * Validate the curated skill dataset for referential integrity, uniqueness,
 * zero alias collisions, valid categories, and zero hierarchy cycles.
 */
export function validateSkillDataset(dataset = CURATED_SKILLS_DATASET) {
  const errors = []
  const allowedCategories = new Set(SKILL_CATEGORIES)
  const bySlug = new Map()
  const canonicalLowerOwner = new Map()
  const aliasOwner = new Map()

  for (let i = 0; i < dataset.length; i += 1) {
    const skill = dataset[i]
    if (!skill.canonicalName || !skill.slug) {
      errors.push(`Record #${i} is missing canonicalName or slug.`)
      continue
    }

    if (!allowedCategories.has(skill.category)) {
      errors.push(`Skill "${skill.canonicalName}" has invalid category "${skill.category}".`)
    }

    if (bySlug.has(skill.slug)) {
      errors.push(
        `Duplicate slug "${skill.slug}" between "${bySlug.get(skill.slug).canonicalName}" and "${skill.canonicalName}".`
      )
    } else {
      bySlug.set(skill.slug, skill)
    }

    const canonKey = normalizeLookupKey(skill.canonicalName)
    if (canonicalLowerOwner.has(canonKey)) {
      errors.push(
        `Duplicate canonicalName "${skill.canonicalName}" colliding with "${canonicalLowerOwner.get(canonKey)}".`
      )
    } else {
      canonicalLowerOwner.set(canonKey, skill.canonicalName)
    }
  }

  // Second pass: check alias collisions, parent refs, related refs, and hierarchy cycles
  for (const skill of dataset) {
    const canonKey = normalizeLookupKey(skill.canonicalName)
    for (const rawAlias of skill.aliases || []) {
      const norm = normalizeLookupKey(rawAlias)
      if (!norm) continue
      if (canonicalLowerOwner.has(norm) && norm !== canonKey) {
        errors.push(
          `Alias "${rawAlias}" on "${skill.canonicalName}" collides with canonical skill "${canonicalLowerOwner.get(norm)}".`
        )
      }
      if (aliasOwner.has(norm) && aliasOwner.get(norm) !== skill.slug) {
        errors.push(
          `Alias "${rawAlias}" on "${skill.canonicalName}" collides with alias on "${aliasOwner.get(norm)}".`
        )
      } else {
        aliasOwner.set(norm, skill.slug)
      }
    }

    if (skill.parentSkillSlug) {
      if (skill.parentSkillSlug === skill.slug) {
        errors.push(`Skill "${skill.canonicalName}" cannot be its own parent.`)
      } else if (!bySlug.has(skill.parentSkillSlug)) {
        errors.push(
          `Skill "${skill.canonicalName}" references unknown parentSkillSlug "${skill.parentSkillSlug}".`
        )
      }
    }

    for (const rel of skill.relatedSlugs || []) {
      if (rel === skill.slug) {
        errors.push(`Skill "${skill.canonicalName}" references itself in relatedSlugs.`)
      } else if (!bySlug.has(rel)) {
        errors.push(`Skill "${skill.canonicalName}" references unknown relatedSlug "${rel}".`)
      }
    }
  }

  // Cycle detection on parentSkillSlug graph
  for (const skill of dataset) {
    const visited = new Set([skill.slug])
    let curr = skill.parentSkillSlug
    while (curr) {
      if (visited.has(curr)) {
        errors.push(`Cyclic parentSkillSlug hierarchy detected involving "${skill.slug}" -> "${curr}".`)
        break
      }
      visited.add(curr)
      curr = bySlug.get(curr)?.parentSkillSlug || null
    }
  }

  return {
    valid: errors.length === 0,
    totalCount: dataset.length,
    errors,
  }
}
