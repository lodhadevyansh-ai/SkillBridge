import { useState } from 'react'
import { ArrowRight, XCircle, X, CheckSquare } from 'lucide-react'
import { Button } from '../ui'

export function BulkActionToolbar({
  selectedCount = 0,
  stages = [],
  submitting = false,
  onBulkMove,
  onBulkReject,
  onClearSelection,
}) {
  const [targetStageId, setTargetStageId] = useState('')
  const [showRejectBox, setShowRejectBox] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [localError, setLocalError] = useState(null)

  if (selectedCount <= 0) return null

  const nonRejectedStages = stages.filter((s) => s.canonicalCategory !== 'rejected')
  const rejectedStage = stages.find((s) => s.canonicalCategory === 'rejected')

  const handleMoveClick = async () => {
    if (!targetStageId) {
      setLocalError('Select a destination stage first.')
      return
    }
    setLocalError(null)
    await onBulkMove(targetStageId)
    setTargetStageId('')
  }

  const handleConfirmReject = async () => {
    const trimmed = rejectReason.trim()
    if (trimmed.length < 3) {
      setLocalError('Rejection reason must be at least 3 characters.')
      return
    }
    setLocalError(null)
    await onBulkReject(rejectedStage?.stageId || 'rejected', trimmed)
    setRejectReason('')
    setShowRejectBox(false)
  }

  return (
    <div
      role="region"
      aria-label="Bulk candidate actions"
      data-testid="bulk-action-toolbar"
      className="p-3.5 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 space-y-2.5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-100">
          <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <span data-testid="bulk-selected-count">
            {selectedCount} candidate{selectedCount === 1 ? '' : 's'} selected
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Bulk move target stage"
            value={targetStageId}
            disabled={submitting}
            onChange={(e) => {
              setTargetStageId(e.target.value)
              if (localError) setLocalError(null)
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
          >
            <option value="">Move to stage...</option>
            {nonRejectedStages.map((st) => (
              <option key={st.stageId} value={st.stageId}>
                {st.name}
              </option>
            ))}
          </select>

          <Button
            size="sm"
            disabled={submitting || !targetStageId}
            onClick={handleMoveClick}
            leftIcon={ArrowRight}
          >
            {submitting ? 'Updating...' : 'Move Selected'}
          </Button>

          <Button
            size="sm"
            variant="danger"
            disabled={submitting}
            onClick={() => {
              setShowRejectBox((v) => !v)
              setLocalError(null)
            }}
            leftIcon={XCircle}
          >
            Bulk Reject
          </Button>

          <Button
            size="sm"
            variant="outline"
            disabled={submitting}
            onClick={() => {
              setShowRejectBox(false)
              setLocalError(null)
              onClearSelection()
            }}
            leftIcon={X}
          >
            Clear
          </Button>
        </div>
      </div>

      {showRejectBox && (
        <div
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-indigo-200/70 dark:border-indigo-800/70"
          data-testid="bulk-reject-panel"
        >
          <input
            type="text"
            aria-label="Bulk rejection reason"
            value={rejectReason}
            disabled={submitting}
            onChange={(e) => {
              setRejectReason(e.target.value)
              if (localError) setLocalError(null)
            }}
            placeholder="Required rejection reason (min 3 characters)..."
            className="flex-1 px-3 py-1.5 rounded-lg text-xs border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          />
          <Button
            size="sm"
            variant="danger"
            disabled={submitting}
            onClick={handleConfirmReject}
          >
            {submitting ? 'Rejecting...' : 'Confirm Bulk Reject'}
          </Button>
        </div>
      )}

      {localError && (
        <p role="alert" data-testid="bulk-toolbar-error" className="text-xs text-red-600 dark:text-red-400 font-medium">
          {localError}
        </p>
      )}
    </div>
  )
}

export default BulkActionToolbar
