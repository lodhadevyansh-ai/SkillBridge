/**
 * Centralized Operational Error Class for SkillBridge Backend
 * Distinguishes expected operational errors (4xx, 503) from unexpected programming exceptions.
 */
export class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message safe for client display
   * @param {number} [statusCode=500] - HTTP status code
   * @param {string} [code] - Machine-readable error code (e.g. 'RESOURCE_NOT_FOUND', 'ALREADY_APPLIED')
   * @param {Object} [details] - Optional structured validation or field details
   */
  constructor(message, statusCode = 500, code = undefined, details = undefined) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.status = statusCode
    this.code = code || AppError.defaultCodeForStatus(statusCode)
    this.isOperational = true
    if (details !== undefined) {
      this.details = details
    }

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor)
    }
  }

  static defaultCodeForStatus(statusCode) {
    switch (statusCode) {
      case 400:
        return 'BAD_REQUEST'
      case 401:
        return 'UNAUTHORIZED'
      case 403:
        return 'FORBIDDEN'
      case 404:
        return 'RESOURCE_NOT_FOUND'
      case 409:
        return 'CONFLICT'
      case 429:
        return 'RATE_LIMIT_EXCEEDED'
      case 503:
        return 'SERVICE_UNAVAILABLE'
      default:
        return 'INTERNAL_SERVER_ERROR'
    }
  }
}

export default AppError
