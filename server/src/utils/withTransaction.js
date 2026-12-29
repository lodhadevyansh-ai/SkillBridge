import mongoose from 'mongoose'
import { isDatabaseConnected } from '../config/database.js'
import { AppError } from './AppError.js'

/**
 * Detect whether a MongoDB error indicates that multi-document ACID transactions
 * are unsupported (e.g., standalone local mongod without replica-set initialization).
 */
export function isUnsupportedTransactionError(err) {
  if (!err) return false
  const msg = String(err.message || '')
  return (
    err.code === 20 ||
    err.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
    msg.includes('sessions are not supported')
  )
}

/**
 * Execute a multi-document MongoDB operation inside an ACID transaction using
 * mongoose.startSession() and session.withTransaction().
 *
 * - On MongoDB Atlas / replica sets: commits atomically or rolls back all writes on error.
 * - On standalone local MongoDB: detects unsupported transaction errors explicitly.
 *   Never claims ACID guarantees when falling back; if allowStandaloneFallback is false,
 *   throws a 503 TRANSACTIONS_UNSUPPORTED error instead of executing partial writes.
 *
 * @param {(session: import('mongoose').ClientSession | null) => Promise<T>} work
 * @param {Object} [options]
 * @param {boolean} [options.allowStandaloneFallback=true]
 * @param {string} [options.operationName='database transaction']
 * @returns {Promise<{ result: T, transactional: boolean }>}
 */
export async function withTransaction(
  work,
  { allowStandaloneFallback = true, operationName = 'database transaction' } = {}
) {
  if (!isDatabaseConnected()) {
    const result = await work(null)
    return { result, transactional: false }
  }

  let session = null
  try {
    session = await mongoose.startSession()
    let txResult
    await session.withTransaction(async () => {
      txResult = await work(session)
    })
    return { result: txResult, transactional: true }
  } catch (err) {
    if (isUnsupportedTransactionError(err)) {
      if (!allowStandaloneFallback) {
        throw new AppError(
          `Operation '${operationName}' requires a MongoDB replica set for ACID transactions.`,
          503,
          'TRANSACTIONS_UNSUPPORTED'
        )
      }
      console.warn(
        `⚠️ [Transaction] MongoDB standalone instance does not support ACID transactions for '${operationName}'. Running non-transactional fallback (no ACID guarantee).`
      )
      const fallbackResult = await work(null)
      return { result: fallbackResult, transactional: false }
    }
    throw err
  } finally {
    if (session) {
      await session.endSession().catch(() => {})
    }
  }
}

/**
 * Ergonomic wrapper returning the callback result directly.
 */
export async function runInTransaction(work, options = {}) {
  const { result } = await withTransaction(work, options)
  return result
}

export default withTransaction
