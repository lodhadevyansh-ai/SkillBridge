import { fileTypeFromBuffer } from 'file-type'
import { PDFParse } from 'pdf-parse'
import mammoth from 'mammoth'
import { AppError } from '../utils/AppError.js'

export const MAX_EXTRACTED_CHARS = 50000
export const MIN_MEANINGFUL_PDF_CHARS = 50
const DEFAULT_EXTRACT_TIMEOUT_MS = 15000

const PDF_MIME = 'application/pdf'
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

function hasPdfSignature(buffer) {
  return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF'
}

function isStructurallyValidDocx(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 30) return false
  // ZIP local file header magic bytes PK\x03\x04
  const isZip =
    buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04
  if (!isZip) return false
  const latin = buffer.toString('latin1')
  return latin.includes('word/document.xml') && latin.includes('[Content_Types].xml')
}

export function normalizeExtractedText(rawText) {
  if (!rawText || typeof rawText !== 'string') return ''

  // Remove NULL bytes & non-printable control chars while preserving newlines and tabs
  const cleaned = rawText
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return cleaned
}

function withTimeout(promise, timeoutMs, message) {
  let timer = null
  const timeoutPromise = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new AppError(message, 408, 'EXTRACTION_TIMEOUT'))
    }, timeoutMs)
  })
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

/**
 * Detect actual document format from binary content (never trusting filename/MIME alone)
 * and extract clean UTF-8 text from PDF or DOCX buffers.
 *
 * @param {Buffer} buffer
 * @param {string} [hintMimeType]
 * @param {Object} [options]
 * @returns {Promise<{ extractedText: string, characterCount: number, documentType: 'pdf'|'docx', warnings: string[] }>}
 */
export async function extractResumeText(
  buffer,
  hintMimeType = '',
  { timeoutMs = DEFAULT_EXTRACT_TIMEOUT_MS, maxChars = MAX_EXTRACTED_CHARS } = {}
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Resume document buffer is empty or missing.', 400, 'EMPTY_FILE')
  }

  const detected = await fileTypeFromBuffer(buffer).catch(() => null)
  let documentType = null

  if (detected?.mime === PDF_MIME || hasPdfSignature(buffer)) {
    documentType = 'pdf'
  } else if (
    detected?.mime === DOCX_MIME ||
    ((detected?.mime === 'application/zip' || hintMimeType === DOCX_MIME) &&
      isStructurallyValidDocx(buffer))
  ) {
    documentType = 'docx'
  } else {
    throw new AppError(
      'Unsupported resume format. Only valid text-based PDF and DOCX files are supported for parsing.',
      400,
      'UNSUPPORTED_FILE_TYPE'
    )
  }

  const warnings = []
  let rawText = ''

  if (documentType === 'pdf') {
    let parser = null
    try {
      parser = new PDFParse({ data: new Uint8Array(buffer) })
      const result = await withTimeout(
        parser.getText(),
        timeoutMs,
        'PDF text extraction timed out.'
      )
      rawText = result?.text || ''
    } catch (err) {
      if (err instanceof AppError) throw err
      throw new AppError(
        'Unable to read PDF document. The file may be corrupted or password-protected.',
        400,
        'CORRUPTED_PDF'
      )
    } finally {
      if (parser && typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {})
      }
    }
  } else {
    if (!isStructurallyValidDocx(buffer)) {
      throw new AppError(
        'Invalid or corrupted DOCX document structure.',
        400,
        'CORRUPTED_DOCX'
      )
    }
    try {
      const result = await withTimeout(
        mammoth.extractRawText({ buffer }),
        timeoutMs,
        'DOCX text extraction timed out.'
      )
      rawText = result?.value || ''
    } catch (err) {
      if (err instanceof AppError) throw err
      throw new AppError(
        'Unable to read DOCX document. The file may be corrupted.',
        400,
        'CORRUPTED_DOCX'
      )
    }
  }

  let extractedText = normalizeExtractedText(rawText)

  if (extractedText.length > maxChars) {
    extractedText = extractedText.slice(0, maxChars)
    warnings.push(
      `Extracted resume text exceeded ${maxChars.toLocaleString()} characters and was truncated safely.`
    )
  }

  const characterCount = extractedText.length

  if (documentType === 'pdf' && characterCount < MIN_MEANINGFUL_PDF_CHARS) {
    warnings.push(
      'This PDF appears to be scanned or image-only (fewer than 50 readable characters found). OCR is not enabled; please upload a text-based PDF or DOCX resume for accurate extraction.'
    )
  } else if (documentType === 'docx' && characterCount === 0) {
    warnings.push('No readable text was found inside this DOCX document.')
  }

  return {
    extractedText,
    characterCount,
    documentType,
    warnings,
  }
}
