/**
 * Transparent, Taxonomy-Backed Resume-to-Job Skill Matching Utility
 *
 * Delegates canonical normalization, alias resolution, and learning guidance
 * to the MongoDB-backed Skill Taxonomy Service (Phase 2.3).
 *
 * NOTE: This is an algorithmic compatibility calculator, NOT generative AI.
 */

import {
  resolveSkillSync,
  normalizeSkillName,
  calculateSkillProximitySync,
} from '../services/skillTaxonomyService.js'

/**
 * Normalizes a skill string into a canonical lowercase lookup key using the
 * MongoDB-backed Skill Taxonomy (falls back to normalized raw string for unknown skills).
 */
export function normalizeSkill(skill) {
  if (!skill || typeof skill !== 'string') return ''
  const resolved = resolveSkillSync(skill, { allowFuzzy: false })
  if (resolved.skill) {
    return resolved.skill.canonicalNameLower
  }
  return normalizeSkillName(skill)
}

function getDemandPriority(demandScore) {
  if (typeof demandScore !== 'number') return 'Recommended'
  if (demandScore >= 85) return 'High'
  if (demandScore >= 65) return 'Medium'
  return 'Recommended'
}

/**
 * Calculates deterministic skill compatibility between student profile skills and job required skills
 * using the centralized Skill Taxonomy for canonical resolution and learning recommendations.
 */
export function calculateSkillMatch(profileSkills = [], jobRequiredSkills = []) {
  const profileList = Array.isArray(profileSkills) ? profileSkills : []
  const requiredList = Array.isArray(jobRequiredSkills) ? jobRequiredSkills : []

  // Resolve student skills once via O(1) taxonomy cache
  const normalizedProfileMap = new Map()
  const resolvedProfileEntries = []
  profileList.forEach((sk) => {
    const resolved = resolveSkillSync(sk, { allowFuzzy: false })
    const key = resolved.skill ? resolved.skill.slug : normalizeSkillName(sk)
    if (key && !normalizedProfileMap.has(key)) {
      normalizedProfileMap.set(key, { raw: sk, resolved })
      resolvedProfileEntries.push({ raw: sk, resolved })
    }
  })

  // Compare against job required skills
  const matchingSkills = []
  const missingSkills = []
  const relatedMatches = []

  requiredList.forEach((reqSkill) => {
    const resolvedReq = resolveSkillSync(reqSkill, { allowFuzzy: false })
    const key = resolvedReq.skill ? resolvedReq.skill.slug : normalizeSkillName(reqSkill)

    if (key && normalizedProfileMap.has(key)) {
      matchingSkills.push({
        skill: reqSkill,
        profileSkill: normalizedProfileMap.get(key).raw,
        normalized: resolvedReq.skill ? resolvedReq.skill.canonicalNameLower : key,
      })
    } else {
      // Check taxonomy proximity for partial/related signal (explainable metadata)
      let bestProximity = null
      for (const profEntry of resolvedProfileEntries) {
        const prox = calculateSkillProximitySync(profEntry.raw, reqSkill)
        if (prox.score > 0 && (!bestProximity || prox.score > bestProximity.score)) {
          bestProximity = {
            requiredSkill: reqSkill,
            profileSkill: profEntry.raw,
            score: prox.score,
            reason: prox.reason,
            explanation: prox.explanation,
          }
        }
      }
      if (bestProximity) {
        relatedMatches.push(bestProximity)
      }

      missingSkills.push({
        skill: reqSkill,
        normalized: resolvedReq.skill ? resolvedReq.skill.canonicalNameLower : key,
        taxonomySkill: resolvedReq.skill,
      })
    }
  })

  const totalRequired = requiredList.length
  const matchCount = matchingSkills.length

  let matchScore = 100
  if (totalRequired > 0) {
    matchScore = Math.min(100, Math.round((matchCount / totalRequired) * 100))
  }

  let matchLevel = 'High Compatibility'
  let matchBadgeColor = 'emerald'
  if (matchScore < 50) {
    matchLevel = 'Growth Opportunity'
    matchBadgeColor = 'amber'
  } else if (matchScore < 75) {
    matchLevel = 'Moderate Match'
    matchBadgeColor = 'indigo'
  }

  // Build targeted improvement suggestions directly from taxonomy metadata
  const suggestedImprovements = missingSkills.slice(0, 4).map((item) => {
    const tax = item.taxonomySkill
    if (tax) {
      return {
        skill: item.skill,
        priority: getDemandPriority(tax.demandScore),
        estHours: tax.estHours || 10,
        tip:
          tax.learningTips ||
          `Build practical fluency in ${tax.canonicalName} and demonstrate it in a portfolio project.`,
      }
    }
    return {
      skill: item.skill,
      priority: 'Recommended',
      estHours: 6,
      tip: `Review foundational concepts and build a hands-on mini-project demonstrating ${item.skill}.`,
    }
  })

  return {
    matchScore,
    matchLevel,
    matchBadgeColor,
    totalRequired,
    matchingCount: matchCount,
    missingCount: missingSkills.length,
    matchingSkills: matchingSkills.map((m) => m.skill),
    missingSkills: missingSkills.map((m) => m.skill),
    relatedMatches,
    suggestedImprovements,
    calculationDetails: {
      formula: 'Match % = (Matching Skills / Total Required Skills) × 100',
      matchingCount: matchCount,
      totalRequired,
      isAI: false,
      algorithm: 'Deterministic skill overlap backed by MongoDB Skill Taxonomy canonicalization',
    },
    disclaimer:
      'This match score is an algorithmic estimate based on listed skills in your candidate profile compared against employer requirements using the SkillBridge Skill Taxonomy. It is provided for informational and self-improvement purposes only, does NOT use generative AI, and does not guarantee shortlisting or hiring success.',
  }
}
