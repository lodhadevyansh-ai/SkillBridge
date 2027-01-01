import {
  HiringPipeline,
  buildDefaultPipelinePayload,
  generatePipelineId,
  generateStageId,
  validatePipelineStages,
} from '../models/HiringPipeline.js'
import { Job } from '../models/Job.js'
import { Application } from '../models/Application.js'
import { APPLICATION_STATUS } from '../constants/applicationStatus.js'
import { runInTransaction } from '../utils/withTransaction.js'
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js'
import { AppError } from '../utils/AppError.js'

/**
 * Normalize incoming stage definitions, generating stable server-side stageIds
 * for new stages while preserving existing stageIds (so renaming/reordering never breaks references).
 */
export function prepareNormalizedStages(
  rawStages = [],
  { existingStageIds = new Set(), preserveProvidedIds = false } = {}
) {
  if (!Array.isArray(rawStages) || rawStages.length < 2) {
    throw new AppError(
      'A hiring pipeline must contain at least 2 stages.',
      400,
      'INVALID_PIPELINE_CONFIG'
    )
  }

  // First pass: assign final stageIds and build tempId/providedId -> finalStageId map
  const idMap = new Map()
  const assignedIds = new Set()

  const mappedStages = rawStages.map((raw, idx) => {
    const providedId = typeof raw.stageId === 'string' ? raw.stageId.trim() : ''
    const tempId = typeof raw.tempId === 'string' ? raw.tempId.trim() : ''

    let finalId
    if (providedId && (existingStageIds.has(providedId) || preserveProvidedIds)) {
      finalId = providedId
    } else {
      finalId = generateStageId('stg')
      while (assignedIds.has(finalId)) {
        finalId = generateStageId('stg')
      }
    }

    if (assignedIds.has(finalId)) {
      throw new AppError(
        `Duplicate stageId '${finalId}' is not allowed.`,
        400,
        'INVALID_PIPELINE_CONFIG'
      )
    }
    assignedIds.add(finalId)

    if (providedId) idMap.set(providedId, finalId)
    if (tempId) idMap.set(tempId, finalId)

    return {
      stageId: finalId,
      name: String(raw.name || '').trim(),
      canonicalCategory: raw.canonicalCategory,
      order: Number.isInteger(raw.order) ? raw.order : idx,
      color: String(raw.color || '#6366F1').trim(),
      isTerminal: Boolean(raw.isTerminal),
      rawAllowedNext: Array.isArray(raw.allowedNextStageIds) ? raw.allowedNextStageIds : [],
      autoNotifyCandidate: raw.autoNotifyCandidate !== false,
    }
  })

  // Second pass: remap allowedNextStageIds using idMap
  const normalized = mappedStages.map((st) => {
    const remappedNext = Array.from(
      new Set(
        st.rawAllowedNext
          .map((ref) => {
            const trimmed = String(ref || '').trim()
            return idMap.get(trimmed) || trimmed
          })
          .filter(Boolean)
      )
    )

    return {
      stageId: st.stageId,
      name: st.name,
      canonicalCategory: st.canonicalCategory,
      order: st.order,
      color: st.color,
      isTerminal: st.isTerminal,
      allowedNextStageIds: st.isTerminal ? [] : remappedNext,
      autoNotifyCandidate: st.autoNotifyCandidate,
    }
  })

  // Sort by order for consistent storage
  normalized.sort((a, b) => a.order - b.order)

  const validation = validatePipelineStages(normalized)
  if (!validation.valid) {
    throw new AppError(
      validation.errors.join(' '),
      400,
      'INVALID_PIPELINE_CONFIG',
      { errors: validation.errors }
    )
  }

  return normalized
}

/**
 * List saved reusable pipeline templates (jobId: null) owned by the authenticated recruiter.
 */
export async function listRecruiterTemplates(recruiterId, query = {}) {
  const { page, limit, skip } = parsePagination({
    page: query.page,
    limit: query.limit,
    defaultLimit: 20,
  })
  const filter = { recruiterId, jobId: null }

  const [templates, total] = await Promise.all([
    HiringPipeline.find(filter)
      .sort({ isDefault: -1, updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    HiringPipeline.countDocuments(filter),
  ])

  return {
    pipelines: templates,
    pagination: buildPaginationMeta({ page, limit, total }),
  }
}

/**
 * Create a new custom reusable pipeline template owned by the authenticated recruiter.
 */
export async function createPipelineTemplate(recruiterId, payload) {
  const normalizedStages = prepareNormalizedStages(payload.stages, {
    preserveProvidedIds: false,
  })

  return runInTransaction(
    async (session) => {
      if (payload.isDefault) {
        await HiringPipeline.updateMany(
          { recruiterId, jobId: null, isDefault: true },
          { $set: { isDefault: false } },
          { session }
        )
      }

      const [created] = await HiringPipeline.create(
        [
          {
            id: generatePipelineId(),
            recruiterId,
            jobId: null,
            name: payload.name.trim(),
            isDefault: Boolean(payload.isDefault),
            stages: normalizedStages,
          },
        ],
        { session }
      )

      return created.toJSON()
    },
    { operationName: 'pipelineService.createPipelineTemplate' }
  )
}

/**
 * Helper to check active candidate occupancy on removed stages and optionally migrate them
 * inside the provided MongoDB transaction session.
 */
async function guardOrMigrateRemovedStages({
  affectedJobIds,
  removedStageIds,
  newStagesById,
  stageMigrations = {},
  actorId,
  session,
}) {
  if (!removedStageIds.length || !affectedJobIds.length) return

  const activeApps = await Application.find({
    jobId: { $in: affectedJobIds },
    status: { $ne: APPLICATION_STATUS.WITHDRAWN },
    $or: [
      { currentStageId: { $in: removedStageIds } },
      { status: { $in: removedStageIds } },
    ],
  }).session(session)

  if (activeApps.length === 0) return

  // Count active candidates per removed stage
  const occupiedMap = new Map()
  for (const app of activeApps) {
    const effectiveStage = removedStageIds.includes(app.currentStageId)
      ? app.currentStageId
      : app.status
    occupiedMap.set(effectiveStage, (occupiedMap.get(effectiveStage) || 0) + 1)
  }

  const blockedStages = []
  for (const [stageId, count] of occupiedMap.entries()) {
    const targetStageId = stageMigrations?.[stageId]
    if (!targetStageId || !newStagesById.has(targetStageId)) {
      blockedStages.push({ stageId, activeCandidates: count })
    }
  }

  if (blockedStages.length > 0) {
    const summary = blockedStages
      .map((b) => `'${b.stageId}' (${b.activeCandidates} active candidate${b.activeCandidates === 1 ? '' : 's'})`)
      .join(', ')
    throw new AppError(
      `Cannot delete stage(s) with active candidates: ${summary}. Provide explicit stageMigrations or move candidates first.`,
      409,
      'STAGE_HAS_ACTIVE_CANDIDATES',
      { blockedStages }
    )
  }

  // Apply explicit safe migrations inside the same transaction
  const now = new Date()
  for (const app of activeApps) {
    const oldStageId = removedStageIds.includes(app.currentStageId)
      ? app.currentStageId
      : app.status
    const targetStage = newStagesById.get(stageMigrations[oldStageId])
    if (!targetStage) continue

    const prevStatus = app.status
    app.currentStageId = targetStage.stageId
    app.status = targetStage.canonicalCategory
    if (!Array.isArray(app.stageHistory)) app.stageHistory = []
    app.stageHistory.push({
      fromStage: prevStatus,
      toStage: targetStage.canonicalCategory,
      changedBy: String(actorId),
      actorRole: 'recruiter',
      reason: `Migrated from removed pipeline stage '${oldStageId}' to '${targetStage.name}'`,
      overrideTerminal: false,
      timestamp: now,
    })
    await app.save({ session })
  }
}

/**
 * Update an existing recruiter-owned pipeline (template or job-specific)
 * with strict ownership checks and HTTP 409 STAGE_HAS_ACTIVE_CANDIDATES protection.
 */
export async function updatePipeline(recruiterId, pipelineId, payload) {
  return runInTransaction(
    async (session) => {
      const pipeline = await HiringPipeline.findOne({ id: pipelineId }).session(session)
      if (!pipeline) {
        throw new AppError(`Hiring pipeline '${pipelineId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (pipeline.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not have permission to modify another recruiter’s pipeline.',
          403,
          'FORBIDDEN'
        )
      }

      if (payload.name !== undefined) {
        pipeline.name = payload.name.trim()
      }

      if (payload.isDefault !== undefined && pipeline.jobId === null) {
        if (payload.isDefault) {
          await HiringPipeline.updateMany(
            { recruiterId, jobId: null, isDefault: true, id: { $ne: pipeline.id } },
            { $set: { isDefault: false } },
            { session }
          )
        }
        pipeline.isDefault = Boolean(payload.isDefault)
      }

      if (Array.isArray(payload.stages)) {
        const existingStageIds = new Set(pipeline.stages.map((s) => s.stageId))
        const normalizedStages = prepareNormalizedStages(payload.stages, {
          existingStageIds,
          preserveProvidedIds: false,
        })

        const newStagesById = new Map(normalizedStages.map((s) => [s.stageId, s]))
        const removedStageIds = Array.from(existingStageIds).filter((id) => !newStagesById.has(id))

        if (removedStageIds.length > 0) {
          // Find all jobs referencing this pipeline
          let affectedJobIds = []
          if (pipeline.jobId) {
            affectedJobIds = [pipeline.jobId]
          } else {
            const linkedJobs = await Job.find({ pipelineId: pipeline.id })
              .select('id')
              .session(session)
              .lean()
            affectedJobIds = linkedJobs.map((j) => j.id)
          }

          await guardOrMigrateRemovedStages({
            affectedJobIds,
            removedStageIds,
            newStagesById,
            stageMigrations: payload.stageMigrations || {},
            actorId: recruiterId,
            session,
          })
        }

        pipeline.stages = normalizedStages
      }

      await pipeline.save({ session })
      return pipeline.toJSON()
    },
    { operationName: 'pipelineService.updatePipeline' }
  )
}

/**
 * Fetch the active HiringPipeline assigned to an owned job.
 * Safely & idempotently initializes an independent default pipeline for legacy jobs without pipelineId.
 */
export async function resolveOrInitializeJobPipeline(recruiterId, jobId) {
  const job = await Job.findOne({ id: jobId }).lean()
  if (!job) {
    throw new AppError(`Job '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  }
  if (job.recruiterId !== recruiterId) {
    throw new AppError(
      'Access denied. You do not own this job posting.',
      403,
      'FORBIDDEN'
    )
  }

  if (job.pipelineId) {
    const existing = await HiringPipeline.findOne({ id: job.pipelineId, recruiterId }).lean()
    if (existing) return existing
  }

  // Idempotent check: see if a job-specific pipeline already exists for this job
  const byJob = await HiringPipeline.findOne({ recruiterId, jobId }).lean()
  if (byJob) {
    if (job.pipelineId !== byJob.id) {
      await Job.updateOne({ id: jobId }, { $set: { pipelineId: byJob.id } })
    }
    return byJob
  }

  // Initialize a fresh independent default pipeline for this legacy job
  return runInTransaction(
    async (session) => {
      const recheck = await HiringPipeline.findOne({ recruiterId, jobId }).session(session).lean()
      if (recheck) {
        await Job.updateOne({ id: jobId }, { $set: { pipelineId: recheck.id } }, { session })
        return recheck
      }

      const payload = buildDefaultPipelinePayload({
        recruiterId,
        jobId,
        name: `${job.title} Pipeline`,
        isDefault: false,
      })

      const [created] = await HiringPipeline.create([payload], { session })
      await Job.updateOne({ id: jobId }, { $set: { pipelineId: created.id } }, { session })
      return created.toJSON()
    },
    { operationName: 'pipelineService.resolveOrInitializeJobPipeline' }
  )
}

/**
 * Assign a saved template or custom pipeline to a job by creating an independent job-specific
 * HiringPipeline (never mutating the reusable source template).
 * Protects existing applications if replacing a pipeline on a job with active candidates.
 */
export async function assignPipelineToJob(
  recruiterId,
  jobId,
  { templateId = null, customPipeline = null, saveAsTemplate = false, templateName = '', stageMigrations = {} } = {}
) {
  return runInTransaction(
    async (session) => {
      const job = await Job.findOne({ id: jobId }).session(session)
      if (!job) {
        throw new AppError(`Job '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (job.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not own this job posting.',
          403,
          'FORBIDDEN'
        )
      }

      let stagesToAssign = null
      let pipelineName = `${job.title} Pipeline`
      let sourceTemplateId = null

      if (customPipeline && Array.isArray(customPipeline.stages)) {
        // Clone/validate custom stages
        stagesToAssign = prepareNormalizedStages(customPipeline.stages, {
          preserveProvidedIds: true,
        })
        pipelineName = (customPipeline.name || pipelineName).trim()

        if (saveAsTemplate) {
          const [savedTemplate] = await HiringPipeline.create(
            [
              {
                id: generatePipelineId(),
                recruiterId,
                jobId: null,
                name: (templateName || customPipeline.name || 'Custom Pipeline Template').trim(),
                isDefault: false,
                stages: stagesToAssign,
              },
            ],
            { session }
          )
          sourceTemplateId = savedTemplate.id
        }
      } else if (templateId) {
        const template = await HiringPipeline.findOne({ id: templateId }).session(session).lean()
        if (!template) {
          throw new AppError(`Pipeline template '${templateId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
        }
        if (template.recruiterId !== recruiterId) {
          throw new AppError(
            'Access denied. You cannot assign another recruiter’s pipeline template.',
            403,
            'FORBIDDEN'
          )
        }
        stagesToAssign = template.stages.map((s) => ({
          stageId: s.stageId,
          name: s.name,
          canonicalCategory: s.canonicalCategory,
          order: s.order,
          color: s.color,
          isTerminal: Boolean(s.isTerminal),
          allowedNextStageIds: [...(s.allowedNextStageIds || [])],
          autoNotifyCandidate: s.autoNotifyCandidate !== false,
        }))
        pipelineName = template.name
        sourceTemplateId = template.id
      } else {
        const defaultPayload = buildDefaultPipelinePayload({
          recruiterId,
          jobId,
          name: pipelineName,
        })
        stagesToAssign = defaultPayload.stages
      }

      // Check active applications on this job for stage compatibility
      const newStagesById = new Map(stagesToAssign.map((s) => [s.stageId, s]))
      const existingApps = await Application.find({
        jobId,
        status: { $ne: APPLICATION_STATUS.WITHDRAWN },
      })
        .select('currentStageId status')
        .session(session)
        .lean()

      const incompatibleStageIds = Array.from(
        new Set(
          existingApps
            .map((a) => a.currentStageId || a.status)
            .filter((sid) => sid && !newStagesById.has(sid))
        )
      )

      if (incompatibleStageIds.length > 0) {
        await guardOrMigrateRemovedStages({
          affectedJobIds: [jobId],
          removedStageIds: incompatibleStageIds,
          newStagesById,
          stageMigrations,
          actorId: recruiterId,
          session,
        })
      }

      // Update existing job-specific pipeline in-place if one exists, otherwise create a new independent one
      let jobPipeline = job.pipelineId
        ? await HiringPipeline.findOne({ id: job.pipelineId, recruiterId, jobId }).session(session)
        : null

      if (jobPipeline) {
        jobPipeline.name = pipelineName
        jobPipeline.sourceTemplateId = sourceTemplateId
        jobPipeline.stages = stagesToAssign
        await jobPipeline.save({ session })
      } else {
        const [created] = await HiringPipeline.create(
          [
            {
              id: generatePipelineId(),
              recruiterId,
              jobId,
              sourceTemplateId,
              name: pipelineName,
              isDefault: false,
              stages: stagesToAssign,
            },
          ],
          { session }
        )
        jobPipeline = created
        job.pipelineId = created.id
        await job.save({ session })
      }

      return jobPipeline.toJSON()
    },
    { operationName: 'pipelineService.assignPipelineToJob' }
  )
}

export const pipelineService = Object.freeze({
  prepareNormalizedStages,
  listRecruiterTemplates,
  createPipelineTemplate,
  updatePipeline,
  resolveOrInitializeJobPipeline,
  assignPipelineToJob,
})

export default pipelineService
