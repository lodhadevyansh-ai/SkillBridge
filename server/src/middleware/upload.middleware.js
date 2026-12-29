import path from 'path'
import multer from 'multer'
import { fileTypeFromBuffer } from 'file-type'
import { AppError } from '../utils/AppError.js'

export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_SIZE_BYTES,
    files: 1,
  },
})

/**
 * Validate binary buffer is a structurally valid PDF or DOCX file using magic bytes.
 * Never trusts filename extensions or browser-supplied MIME headers.
 */
export async function validateResumeBuffer(buffer, originalName = 'resume.pdf') {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Resume file is missing or empty.', 400, 'MISSING_FILE')
  }

  if (buffer.length > MAX_RESUME_SIZE_BYTES) {
    throw new AppError('File size exceeds maximum allowed limit of 5 MB.', 400, 'FILE_TOO_LARGE')
  }

  const cleanBasename = path.basename(originalName || 'resume.pdf').replace(/\0/g, '')
  const parts = cleanBasename.split('.')
  if (parts.length > 2) {
    throw new AppError(
      'Invalid filename. Double extensions are not permitted.',
      400,
      'INVALID_FILENAME'
    )
  }

  const detected = await fileTypeFromBuffer(buffer)
  if (!detected) {
    throw new AppError(
      'Unable to verify file signature. Only valid PDF and DOCX documents are permitted.',
      400,
      'INVALID_FILE_SIGNATURE'
    )
  }

  // Case 1: PDF validation (%PDF- magic header + structural EOF/header check)
  if (detected.mime === 'application/pdf') {
    const header = buffer.subarray(0, 5).toString('ascii')
    const tail = buffer.subarray(Math.max(0, buffer.length - 1024)).toString('latin1')
    const fullLatin1 = buffer.length < 4096 ? buffer.toString('latin1') : tail
    const hasEofOrObj =
      fullLatin1.includes('%%EOF') ||
      fullLatin1.includes('endobj') ||
      fullLatin1.includes('/Type')
    if (header !== '%PDF-' || buffer.length < 20 || !hasEofOrObj) {
      throw new AppError(
        'The uploaded PDF appears corrupted or truncated. Please upload a valid PDF document.',
        400,
        'CORRUPTED_FILE'
      )
    }

    return {
      mime: 'application/pdf',
      ext: 'pdf',
      safeName: cleanBasename.replace(/[^a-zA-Z0-9._-]/g, '_'),
      originalName: cleanBasename,
      size: buffer.length,
    }
  }

  // Case 2: DOCX validation (ZIP container MUST contain [Content_Types].xml AND word/document.xml)
  if (
    detected.mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    detected.mime === 'application/zip'
  ) {
    const zipSignature = buffer.subarray(0, 4)
    const isPkZip = zipSignature[0] === 0x50 && zipSignature[1] === 0x4b
    const contentScan = buffer.toString('latin1')
    const hasContentTypes = contentScan.includes('[Content_Types].xml')
    const hasWordDocument = contentScan.includes('word/document.xml')

    if (!isPkZip || !hasContentTypes || !hasWordDocument) {
      throw new AppError(
        'Invalid DOCX file. Arbitrary ZIP archives or corrupted Word documents are not permitted.',
        400,
        'INVALID_DOCX_STRUCTURE'
      )
    }

    return {
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ext: 'docx',
      safeName: cleanBasename.replace(/[^a-zA-Z0-9._-]/g, '_'),
      originalName: cleanBasename,
      size: buffer.length,
    }
  }

  // Reject executables, scripts, images, HTML, etc.
  if (!ALLOWED_MIMES.has(detected.mime)) {
    throw new AppError(
      `Unsupported or unsafe file signature detected (${detected.mime}). Only PDF and DOCX resumes are permitted.`,
      400,
      'INVALID_FILE_SIGNATURE'
    )
  }

  throw new AppError('Unsupported file format.', 400, 'INVALID_FILE_FORMAT')
}

/**
 * Express middleware handling multipart/form-data resume upload + binary magic-byte validation.
 */
export function resumeUploadMiddleware(req, res, next) {
  upload.single('resume')(req, res, async (multerErr) => {
    if (multerErr) {
      if (multerErr instanceof multer.MulterError && multerErr.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError('File size exceeds maximum allowed limit of 5 MB.', 400, 'FILE_TOO_LARGE'))
      }
      return next(new AppError(multerErr.message || 'File upload failed.', 400, 'UPLOAD_ERROR'))
    }

    if (!req.file || !req.file.buffer) {
      return next(
        new AppError(
          'Resume file is required. Please upload a PDF or DOCX file via multipart/form-data.',
          400,
          'MISSING_FILE'
        )
      )
    }

    try {
      const verified = await validateResumeBuffer(req.file.buffer, req.file.originalname)
      req.verifiedFile = {
        ...verified,
        buffer: req.file.buffer,
      }
      return next()
    } catch (err) {
      return next(err)
    }
  })
}
