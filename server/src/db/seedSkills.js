import 'dotenv/config'
import { fileURLToPath } from 'url'
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from '../config/database.js'
import { Skill } from '../models/Skill.js'
import { CURATED_SKILLS_DATASET, validateSkillDataset } from './skillsData/index.js'

/**
 * Idempotently seed the Skill Taxonomy collection into MongoDB.
 * - Uses stable `slug` as identifier.
 * - Never duplicates records on repeated runs.
 * - Never overwrites admin-customized fields or resets `isActive` on existing records.
 * - Never deletes admin-created skills absent from the seed dataset.
 */
export async function seedSkills({ dataset = CURATED_SKILLS_DATASET, silent = false } = {}) {
  const validation = validateSkillDataset(dataset)
  if (!validation.valid) {
    const preview = validation.errors.slice(0, 10).join('\n  - ')
    throw new Error(
      `Skill dataset validation failed (${validation.errors.length} error(s)):\n  - ${preview}`
    )
  }

  if (!isDatabaseConnected()) {
    throw new Error('Cannot seed skills: MongoDB connection is not active.')
  }

  // Check existing slugs & canonical names to avoid clobbering admin-managed records
  const existingDocs = await Skill.find(
    {},
    { slug: 1, canonicalNameLower: 1, aliasesNormalized: 1 }
  ).lean()

  const existingSlugs = new Set(existingDocs.map((d) => d.slug))
  const existingCanonicals = new Set(existingDocs.map((d) => d.canonicalNameLower))
  const existingAliases = new Map()
  for (const doc of existingDocs) {
    for (const alias of doc.aliasesNormalized || []) {
      existingAliases.set(alias, doc.slug)
    }
  }

  const bulkOps = []
  let skipped = 0

  for (const record of dataset) {
    if (existingSlugs.has(record.slug)) {
      // Already present — preserve admin-customized fields and isActive untouched
      skipped += 1
      continue
    }

    if (existingCanonicals.has(record.canonicalNameLower)) {
      skipped += 1
      continue
    }

    // Filter out any seed alias that would collide with an already-existing admin alias
    const safeAliases = []
    const safeAliasesNormalized = []
    for (let i = 0; i < (record.aliases || []).length; i += 1) {
      const raw = record.aliases[i]
      const norm = record.aliasesNormalized[i]
      if (!existingAliases.has(norm) && !existingCanonicals.has(norm)) {
        safeAliases.push(raw)
        safeAliasesNormalized.push(norm)
      }
    }

    bulkOps.push({
      updateOne: {
        filter: { slug: record.slug },
        update: {
          $setOnInsert: {
            canonicalName: record.canonicalName,
            canonicalNameLower: record.canonicalNameLower,
            slug: record.slug,
            category: record.category,
            aliases: safeAliases,
            aliasesNormalized: safeAliasesNormalized,
            parentSkillSlug: record.parentSkillSlug,
            relatedSlugs: record.relatedSlugs,
            learningResources: record.learningResources || [],
            demandScore: record.demandScore,
            learningTips: record.learningTips,
            estHours: record.estHours,
            isActive: true,
          },
        },
        upsert: true,
      },
    })
  }

  let inserted = 0
  let updated = 0

  if (bulkOps.length > 0) {
    const result = await Skill.bulkWrite(bulkOps, { ordered: false })
    inserted = result.upsertedCount || 0
    updated = result.modifiedCount || 0
  }

  const unchanged = skipped
  const summary = {
    totalDataset: dataset.length,
    inserted,
    updated,
    unchanged,
    skipped,
  }

  if (!silent) {
    console.log(
      `🌱 [SkillTaxonomy] Seed summary: total=${summary.totalDataset}, inserted=${summary.inserted}, updated=${summary.updated}, unchanged=${summary.unchanged}, skipped=${summary.skipped}`
    )
  }

  return summary
}

async function runCli() {
  console.log('=====================================================')
  console.log('🌱 SkillBridge Curated Skill Taxonomy Seeder (500+)')
  console.log('=====================================================')

  try {
    const conn = await connectDatabase()
    if (!conn || !isDatabaseConnected()) {
      throw new Error('MONGODB_URI is required and must connect successfully to seed skills.')
    }

    await seedSkills({ silent: false })
    console.log('✅ Skill taxonomy seeding completed successfully.')
    process.exitCode = 0
  } catch (err) {
    console.error('❌ Skill taxonomy seeding failed:', err.message)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

const isDirectExecution =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]

if (isDirectExecution) {
  runCli()
}
