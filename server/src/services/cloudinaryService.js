import { v2 as cloudinary } from 'cloudinary'
import crypto from 'crypto'
import { AppError } from '../utils/AppError.js'

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  )
}

function configureCloudinary() {
  if (!isCloudinaryConfigured()) return false
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  })
  return true
}

// Bounded in-memory binary cache strictly for non-production environments without Cloudinary credentials
const MAX_LOCAL_CACHE_ENTRIES = 50
const localBufferCache = new Map()

function cacheLocalBuffer(publicId, buffer) {
  if (!publicId || !Buffer.isBuffer(buffer)) return
  if (localBufferCache.size >= MAX_LOCAL_CACHE_ENTRIES) {
    const oldestKey = localBufferCache.keys().next().value
    localBufferCache.delete(oldestKey)
  }
  localBufferCache.set(publicId, Buffer.from(buffer))
}

/**
 * SkillBridge Cloudinary Storage Service
 * Uploads real binary buffers as private authenticated raw assets, generates time-limited
 * signed download URLs, and cleans up deleted user assets safely.
 */
export const cloudinaryService = {
  isConfigured: isCloudinaryConfigured,

  /**
   * Upload a verified binary buffer to Cloudinary as a private authenticated asset.
   * Never fabricates a public URL; in production, fails cleanly if Cloudinary is unconfigured.
   *
   * @param {Buffer} buffer
   * @param {Object} options - { folder, publicId, resourceType }
   */
  async uploadBuffer(buffer, { folder = 'resumes', publicId, resourceType = 'raw' } = {}) {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new AppError('Cannot upload empty file buffer.', 400, 'MISSING_FILE')
    }

    if (configureCloudinary()) {
      return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            resource_type: resourceType,
            type: 'authenticated',
            folder: publicId?.includes('/') ? undefined : folder,
            public_id: publicId,
            overwrite: false,
          },
          (err, result) => {
            if (err || !result) {
              return reject(
                new AppError(
                  `Failed to store file securely in cloud storage: ${err?.message || 'Unknown error'}`,
                  502,
                  'CLOUDINARY_UPLOAD_FAILED'
                )
              )
            }
            return resolve({
              success: true,
              publicId: result.public_id,
              resourceType: result.resource_type || resourceType,
              bytes: result.bytes || buffer.length,
              format: result.format || null,
              version: result.version || null,
              accessMode: 'authenticated',
            })
          }
        )
        uploadStream.end(buffer)
      })
    }

    if (process.env.NODE_ENV === 'production') {
      throw new AppError(
        'Cloud file storage is not configured on the server.',
        503,
        'CLOUDINARY_NOT_CONFIGURED'
      )
    }

    // Non-production local/CI fallback when Cloudinary credentials are absent
    const finalPublicId = publicId || `${folder}/${Date.now()}_${crypto.randomBytes(6).toString('hex')}`
    cacheLocalBuffer(finalPublicId, buffer)
    return {
      success: true,
      simulated: true,
      publicId: finalPublicId,
      resourceType,
      bytes: buffer.length,
      accessMode: 'authenticated',
    }
  },

  /**
   * Securely retrieve private binary asset bytes for server-side processing (e.g., resume parsing).
   * In production, fetches via short-lived authenticated signed Cloudinary URL.
   * In non-production without Cloudinary credentials, reads from the bounded local upload cache.
   */
  async downloadBuffer(publicId, resourceType = 'raw') {
    if (!publicId) {
      throw new AppError('Asset public ID is required to download file.', 400, 'BAD_REQUEST')
    }

    if (configureCloudinary()) {
      const signed = this.generateSignedDownloadUrl(publicId, 120, resourceType)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 15000)
      try {
        const res = await fetch(signed.url, { signal: controller.signal })
        if (!res.ok) {
          throw new AppError(
            `Failed to retrieve private resume asset from cloud storage (HTTP ${res.status}).`,
            502,
            'CLOUDINARY_DOWNLOAD_FAILED'
          )
        }
        const arrayBuf = await res.arrayBuffer()
        return Buffer.from(arrayBuf)
      } catch (err) {
        if (err instanceof AppError) throw err
        throw new AppError(
          'Unable to download private resume file from cloud storage.',
          502,
          'CLOUDINARY_DOWNLOAD_FAILED'
        )
      } finally {
        clearTimeout(timer)
      }
    }

    if (process.env.NODE_ENV === 'production') {
      throw new AppError(
        'Cloud file storage is not configured on the server.',
        503,
        'CLOUDINARY_NOT_CONFIGURED'
      )
    }

    const cached = localBufferCache.get(publicId)
    if (!cached) {
      throw new AppError(
        'Resume binary data is not available for parsing. Please re-upload the resume file.',
        404,
        'RESUME_BINARY_NOT_FOUND'
      )
    }
    return Buffer.from(cached)
  },

  /**
   * Generate a time-limited signed download URL for a private authenticated asset.
   *
   * @param {string} publicId
   * @param {number} [expiresInSec=300] - Default 5 minutes
   * @param {string} [resourceType='raw']
   */
  generateSignedDownloadUrl(publicId, expiresInSec = 300, resourceType = 'raw') {
    if (!publicId) {
      throw new AppError('Asset public ID is required to generate signed URL.', 400, 'BAD_REQUEST')
    }

    const ttlSec = Math.min(Math.max(30, Number(expiresInSec) || 300), 3600)
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSec

    if (configureCloudinary()) {
      const signedUrl = cloudinary.url(publicId, {
        resource_type: resourceType,
        type: 'authenticated',
        sign_url: true,
        secure: true,
        expires_at: expiresAt,
      })
      return {
        url: signedUrl,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
        expiresInSec: ttlSec,
      }
    }

    if (process.env.NODE_ENV === 'production') {
      throw new AppError(
        'Cloud file storage is not configured on the server.',
        503,
        'CLOUDINARY_NOT_CONFIGURED'
      )
    }

    // Deterministic HMAC-signed URL strictly for non-production test environments without Cloudinary credentials
    const secret = process.env.JWT_SECRET || 'skillbridge_dev_signed_url_secret'
    const sig = crypto
      .createHmac('sha256', secret)
      .update(`${publicId}:${expiresAt}`)
      .digest('base64url')
      .slice(0, 16)

    return {
      url: `https://res.cloudinary.com/skillbridge-dev/${resourceType}/authenticated/s--${sig}--/${encodeURI(publicId)}?expires_at=${expiresAt}`,
      expiresAt: new Date(expiresAt * 1000).toISOString(),
      expiresInSec: ttlSec,
      simulated: true,
    }
  },

  /**
   * Delete an asset from Cloudinary storage
   */
  async deleteFile(publicId, resourceType = 'raw') {
    if (!publicId) return { success: false, message: 'No public ID provided' }

    if (configureCloudinary()) {
      try {
        const result = await cloudinary.uploader.destroy(publicId, {
          resource_type: resourceType,
          type: 'authenticated',
        })
        return { success: result.result === 'ok' || result.result === 'not found', result }
      } catch (err) {
        console.warn(`[CloudinaryService] Warning destroying file ${publicId}:`, err.message)
        return { success: false, error: err.message }
      }
    }

    localBufferCache.delete(publicId)
    return {
      success: true,
      simulated: true,
      publicId,
      message: `Cleaned up file ${publicId} successfully from Cloudinary storage.`,
    }
  },

  /**
   * Clean up all personal uploaded files belonging to a specific user
   */
  async cleanupUserFiles(userId, { resumes = [], avatarUrl = null } = {}) {
    if (!userId) return { success: false, deletedCount: 0 }

    const results = []

    if (Array.isArray(resumes)) {
      for (const resume of resumes) {
        const publicId =
          resume.publicId || (resume.url ? this.extractPublicIdFromUrl(resume.url) : null)
        if (publicId && (publicId.includes(userId) || publicId.startsWith(`resumes/${userId}`))) {
          const res = await this.deleteFile(publicId, 'raw')
          results.push({ type: 'resume', publicId, status: res.success ? 'deleted' : 'failed' })
        }
      }
    }

    if (avatarUrl && avatarUrl.includes('cloudinary.com') && avatarUrl.includes(userId)) {
      const publicId = this.extractPublicIdFromUrl(avatarUrl)
      if (publicId) {
        const res = await this.deleteFile(publicId, 'image')
        results.push({ type: 'avatar', publicId, status: res.success ? 'deleted' : 'failed' })
      }
    }

    return {
      success: true,
      userId,
      deletedCount: results.length,
      details: results,
    }
  },

  extractPublicIdFromUrl(url) {
    if (!url || typeof url !== 'string') return null
    try {
      const parts = url.split(/\/(?:upload|authenticated)\//)
      if (parts.length < 2) return null
      const afterUpload = parts[1].replace(/^s--[^-]+--\//, '').replace(/^v\d+\//, '').split('?')[0]
      return afterUpload.replace(/\.[^/.]+$/, '')
    } catch {
      return null
    }
  },
}
