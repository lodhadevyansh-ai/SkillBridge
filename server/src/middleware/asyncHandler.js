/**
 * Express 4.x Async Route Handler Wrapper
 * Catches rejected promises from async controllers and forwards them to global error middleware.
 *
 * @param {Function} fn - Async Express controller (req, res, next) => Promise<any>
 * @returns {Function} Wrapped Express middleware
 */
export function asyncHandler(fn) {
  return function wrappedAsyncHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

export default asyncHandler
