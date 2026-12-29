/**
 * Standardized Pagination Utility
 * Enforces safe page/limit defaults, maximum page size of 50, and consistent metadata.
 */

export const DEFAULT_PAGE = 1
export const DEFAULT_LIMIT = 10
export const MAX_LIMIT = 50
export const MAX_PAGE = 10000

/**
 * Normalize and clamp pagination query inputs safely.
 *
 * @param {Object} [params]
 * @param {number|string} [params.page=1]
 * @param {number|string} [params.limit=10]
 * @param {number} [params.defaultLimit=10]
 * @returns {{ page: number, limit: number, skip: number }}
 */
export function parsePagination({ page, limit, defaultLimit = DEFAULT_LIMIT } = {}) {
  const parsedPage = Number.parseInt(page, 10)
  const safePage =
    Number.isFinite(parsedPage) && parsedPage >= 1
      ? Math.min(parsedPage, MAX_PAGE)
      : DEFAULT_PAGE

  const parsedLimit = Number.parseInt(limit, 10)
  const fallbackLimit = Math.min(Math.max(1, defaultLimit), MAX_LIMIT)
  const safeLimit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(parsedLimit, MAX_LIMIT)
      : fallbackLimit

  return {
    page: safePage,
    limit: safeLimit,
    skip: (safePage - 1) * safeLimit,
  }
}

/**
 * Build consistent pagination metadata envelope.
 */
export function buildPaginationMeta({ page, limit, total }) {
  const safeTotal = Math.max(0, Number(total) || 0)
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / limit)
  const startIndex = safeTotal === 0 ? 0 : (page - 1) * limit + 1
  const endIndex = Math.min(page * limit, safeTotal)

  return {
    page,
    limit,
    total: safeTotal,
    totalPages,
    hasPrev: page > 1,
    hasNext: page < totalPages,
    startIndex,
    endIndex,
  }
}
