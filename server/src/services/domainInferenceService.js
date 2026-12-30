/**
 * Deterministic, explainable Primary Domain inference helper for Candidate Profile Intelligence.
 * Uses normalized skill categories plus experience, project, and education signals.
 */

const DOMAIN_SIGNAL_KEYWORDS = {
  'Frontend Engineering': [
    'frontend', 'front-end', 'react', 'vue', 'angular', 'next.js', 'tailwind', 'css', 'html', 'ui developer',
  ],
  'Backend Engineering': [
    'backend', 'back-end', 'node.js', 'express', 'microservices', 'rest api', 'graphql', 'django', 'spring', 'postgresql', 'mongodb', 'redis',
  ],
  'Data Science': [
    'data science', 'data scientist', 'pandas', 'numpy', 'analytics', 'tableau', 'power bi', 'statistics', 'data analysis', 'sql',
  ],
  'Machine Learning': [
    'machine learning', 'deep learning', 'pytorch', 'tensorflow', 'llm', 'nlp', 'computer vision', 'scikit-learn', 'ml engineer', 'ai engineer',
  ],
  'DevOps and Cloud': [
    'devops', 'docker', 'kubernetes', 'aws', 'gcp', 'azure', 'terraform', 'ci/cd', 'sre', 'cloud engineer', 'linux',
  ],
  'UI/UX Design': [
    'figma', 'ui/ux', 'wireframing', 'prototyping', 'user research', 'design systems', 'product designer', 'ux designer',
  ],
  'Product Management': [
    'product manager', 'product management', 'roadmap', 'agile', 'scrum', 'stakeholder', 'kpi', 'okr',
  ],
}

const CATEGORY_TO_DOMAIN_WEIGHT = {
  // Phase 2.3 Canonical Taxonomy Categories
  'Frontend Development': { 'Frontend Engineering': 2.0 },
  'Backend Development': { 'Backend Engineering': 2.0 },
  'Full Stack Development': { 'Frontend Engineering': 1.2, 'Backend Engineering': 1.2 },
  'Programming Languages': { 'Backend Engineering': 0.7, 'Frontend Engineering': 0.7 },
  Databases: { 'Backend Engineering': 1.2, 'Data Science': 0.6 },
  'Cloud Computing': { 'DevOps and Cloud': 2.0 },
  DevOps: { 'DevOps and Cloud': 2.0 },
  'Data Science': { 'Data Science': 2.0 },
  'Machine Learning': { 'Machine Learning': 2.2 },
  'Artificial Intelligence': { 'Machine Learning': 2.0 },
  Cybersecurity: { 'DevOps and Cloud': 1.2, 'Backend Engineering': 0.8 },
  'Mobile Development': { 'Frontend Engineering': 1.6 },
  'UI/UX Design': { 'UI/UX Design': 2.2 },
  'Product Management': { 'Product Management': 2.0 },
  'Business and Analytics': { 'Data Science': 1.2, 'Product Management': 1.0 },
  'Testing and QA': { 'Frontend Engineering': 0.6, 'Backend Engineering': 0.6 },
  // Legacy Phase 2.2 Categories (preserved for historical records)
  Frontend: { 'Frontend Engineering': 2.0 },
  Backend: { 'Backend Engineering': 2.0 },
  Database: { 'Backend Engineering': 1.2, 'Data Science': 0.6 },
  'Cloud and DevOps': { 'DevOps and Cloud': 2.0 },
  'Data and Analytics': { 'Data Science': 2.0 },
  'AI and Machine Learning': { 'Machine Learning': 2.2 },
  Design: { 'UI/UX Design': 2.2 },
  'Product and Management': { 'Product Management': 2.0 },
  'Full Stack': { 'Frontend Engineering': 1.2, 'Backend Engineering': 1.2 },
}

const MIN_EVIDENCE_SCORE = 3.0

/**
 * Infer a deterministic primary professional domain from profile evidence.
 * Returns 'Other' when evidence is insufficient rather than guessing from a single weak signal.
 */
export function inferPrimaryDomain({
  normalizedSkills = [],
  experience = [],
  projects = [],
  education = [],
} = {}) {
  const scores = {
    'Frontend Engineering': 0,
    'Backend Engineering': 0,
    'Data Science': 0,
    'Machine Learning': 0,
    'DevOps and Cloud': 0,
    'UI/UX Design': 0,
    'Product Management': 0,
  }

  // 1. Score from normalized skill categories (verified skills carry full weight; unverified carry 0.6x)
  for (const skill of normalizedSkills) {
    if (!skill?.canonicalName) continue
    const multiplier = skill.verified ? 1.0 : 0.6
    const catWeights = CATEGORY_TO_DOMAIN_WEIGHT[skill.category]
    if (catWeights) {
      for (const [domain, weight] of Object.entries(catWeights)) {
        scores[domain] += weight * multiplier
      }
    }
  }

  // 2. Score from experience titles/descriptions, project technologies/descriptions, and education fields
  const textCorpus = [
    ...experience.map((e) => `${e?.title || ''} ${e?.description || ''}`),
    ...projects.map(
      (p) =>
        `${p?.title || ''} ${p?.description || ''} ${(p?.technologies || p?.skills || []).join(' ')}`
    ),
    ...education.map((ed) => `${ed?.degree || ''} ${ed?.fieldOfStudy || ''}`),
  ]
    .join(' ')
    .toLowerCase()

  if (textCorpus.trim()) {
    for (const [domain, keywords] of Object.entries(DOMAIN_SIGNAL_KEYWORDS)) {
      let keywordHits = 0
      for (const kw of keywords) {
        if (textCorpus.includes(kw)) {
          keywordHits += 1
        }
      }
      scores[domain] += Math.min(4, keywordHits * 0.9)
    }
  }

  // 3. Full Stack synthesis: strong evidence in BOTH Frontend and Backend
  const fe = scores['Frontend Engineering']
  const be = scores['Backend Engineering']
  if (fe >= 2.5 && be >= 2.5 && Math.abs(fe - be) <= Math.max(fe, be) * 0.5) {
    const combinedFullStack = (fe + be) * 0.75
    const highestOther = Math.max(
      scores['Data Science'],
      scores['Machine Learning'],
      scores['DevOps and Cloud'],
      scores['UI/UX Design'],
      scores['Product Management']
    )
    if (combinedFullStack >= highestOther) {
      return 'Full Stack Development'
    }
  }

  // 4. Pick highest-scoring domain deterministically if it clears minimum evidence threshold
  const ranked = Object.entries(scores).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1]
    return a[0].localeCompare(b[0])
  })

  const [topDomain, topScore] = ranked[0] || ['Other', 0]
  if (topScore < MIN_EVIDENCE_SCORE) {
    return 'Other'
  }

  return topDomain
}
