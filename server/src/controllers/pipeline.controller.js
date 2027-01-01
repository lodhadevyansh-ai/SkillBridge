import { pipelineService } from '../services/pipelineService.js'
import { auditLogger } from '../services/auditLogger.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

export const listPipelines = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const result = await pipelineService.listRecruiterTemplates(req.user.id, req.query)
  return res.status(200).json({
    success: true,
    data: result.pipelines,
    pipelines: result.pipelines,
    pagination: result.pagination,
  })
})

export const createPipeline = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const created = await pipelineService.createPipelineTemplate(req.user.id, req.body)

  auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'PIPELINE_TEMPLATE_CREATED',
    targetType: 'pipeline',
    targetId: created.id,
    ipAddress: req.ip,
    metadata: { name: created.name, stageCount: created.stages.length },
  })

  return res.status(201).json({
    success: true,
    data: created,
    pipeline: created,
    message: `Pipeline template '${created.name}' created successfully.`,
  })
})

export const updatePipeline = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const updated = await pipelineService.updatePipeline(req.user.id, req.params.id, req.body)

  auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'PIPELINE_UPDATED',
    targetType: 'pipeline',
    targetId: updated.id,
    ipAddress: req.ip,
    metadata: { name: updated.name, stageCount: updated.stages.length, jobId: updated.jobId },
  })

  return res.status(200).json({
    success: true,
    data: updated,
    pipeline: updated,
    message: `Pipeline '${updated.name}' updated successfully.`,
  })
})

export const getJobPipeline = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const pipeline = await pipelineService.resolveOrInitializeJobPipeline(
    req.user.id,
    req.params.jobId
  )
  return res.status(200).json({
    success: true,
    data: pipeline,
    pipeline,
  })
})

export const assignJobPipeline = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED')
  }
  const pipeline = await pipelineService.assignPipelineToJob(
    req.user.id,
    req.params.jobId,
    req.body
  )

  auditLogger.log({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'JOB_PIPELINE_ASSIGNED',
    targetType: 'job',
    targetId: req.params.jobId,
    ipAddress: req.ip,
    metadata: { pipelineId: pipeline.id, name: pipeline.name },
  })

  return res.status(200).json({
    success: true,
    data: pipeline,
    pipeline,
    message: `Hiring pipeline '${pipeline.name}' assigned to job successfully.`,
  })
})
