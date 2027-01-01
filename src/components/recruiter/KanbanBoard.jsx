import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Search,
  Sparkles,
  Filter,
  Users,
} from 'lucide-react'
import { Button, Card, Modal, Skeleton, Textarea, EmptyState } from '../ui'
import { KanbanColumn } from './KanbanColumn'
import { CandidateKanbanCard } from './CandidateKanbanCard'
import { BulkActionToolbar } from './BulkActionToolbar'
import { recruiterService } from '../../services/recruiterService'
import {
  applyOptimisticMove,
  applyOptimisticBulkMove,
  filterKanbanColumns,
} from '../../utils/kanbanHelpers'

export function KanbanBoard({
  jobId,
  initialBoard = null,
  externalSearch = '',
  onInspectCandidate,
  onBoardChanged,
}) {
  const [board, setBoard] = useState(initialBoard)
  const [loading, setLoading] = useState(!initialBoard && Boolean(jobId))
  const [error, setError] = useState(null)
  const [feedback, setFeedback] = useState(null) // { type: 'success' | 'error', message: string }

  // Filters
  const [searchQuery, setSearchQuery] = useState(externalSearch || '')
  const [minMatchScore, setMinMatchScore] = useState('')
  const [skillFilter, setSkillFilter] = useState('')

  // Selection & Pending State
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [pendingMoveIds, setPendingMoveIds] = useState(() => new Set())
  const [bulkSubmitting, setBulkSubmitting] = useState(false)
  const [activeCard, setActiveCard] = useState(null)

  // Rejection Reason Modal (when dropping onto a Rejected column)
  const [pendingRejectMove, setPendingRejectMove] = useState(null) // { applicationId, targetStageId, candidateName }
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState(null)

  const columnsRef = useRef(board?.columns || [])
  useEffect(() => {
    columnsRef.current = board?.columns || []
  }, [board])

  const showFeedback = useCallback((type, message) => {
    setFeedback({ type, message })
  }, [])

  const loadBoard = useCallback(async () => {
    if (!jobId) return
    try {
      setLoading(true)
      setError(null)
      const data = await recruiterService.getJobBoard(jobId)
      setBoard(data)
      // Prune selections for applications no longer present on this board
      const liveIds = new Set()
      ;(data?.columns || []).forEach((col) => {
        ;(col.candidates || []).forEach((c) => liveIds.add(c.applicationId || c.id))
      })
      setSelectedIds((prev) => {
        const next = new Set()
        prev.forEach((id) => {
          if (liveIds.has(id)) next.add(id)
        })
        return next
      })
    } catch (err) {
      setError(err.message || 'Unable to load Kanban recruitment board.')
    } finally {
      setLoading(false)
    }
  }, [jobId])

  useEffect(() => {
    if (initialBoard || !jobId) return
    let active = true
    const run = async () => {
      try {
        setLoading(true)
        setError(null)
        const data = await recruiterService.getJobBoard(jobId)
        if (active) {
          setBoard(data)
          setSelectedIds(new Set())
        }
      } catch (err) {
        if (active) setError(err.message || 'Unable to load Kanban recruitment board.')
      } finally {
        if (active) setLoading(false)
      }
    }
    run()
    return () => {
      active = false
    }
  }, [jobId, initialBoard])

  // Sensors for mouse, touch, and keyboard drag-and-drop
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor)
  )

  // Accessible screen-reader announcements for dnd-kit
  const announcements = useMemo(
    () => ({
      onDragStart({ active }) {
        const name = active?.data?.current?.candidateName || 'Candidate'
        return `Picked up ${name}. Use arrow keys to move to another pipeline stage.`
      },
      onDragOver({ active, over }) {
        const name = active?.data?.current?.candidateName || 'Candidate'
        const stage = over?.data?.current?.stageName
        return stage ? `${name} is over ${stage} stage.` : `${name} is not over a drop zone.`
      },
      onDragEnd({ active, over }) {
        const name = active?.data?.current?.candidateName || 'Candidate'
        const stage = over?.data?.current?.stageName
        return stage ? `Dropped ${name} into ${stage}.` : `Dropped ${name}.`
      },
      onDragCancel({ active }) {
        const name = active?.data?.current?.candidateName || 'Candidate'
        return `Cancelled moving ${name}.`
      },
    }),
    []
  )

  const handleToggleSelect = useCallback((appId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(appId)) next.delete(appId)
      else next.add(appId)
      return next
    })
  }, [])

  // Execute optimistic single-candidate stage move with guaranteed rollback on error
  const executeStageMove = useCallback(
    async (applicationId, targetStageId, { reason = '' } = {}) => {
      if (!applicationId || !targetStageId) return
      if (pendingMoveIds.has(applicationId)) return

      const previousColumns = columnsRef.current
      const { nextColumns, movedCard, fromStageId } = applyOptimisticMove(
        previousColumns,
        applicationId,
        targetStageId
      )

      if (!movedCard || !fromStageId) return

      // Optimistically update board UI immediately
      setBoard((prev) => (prev ? { ...prev, columns: nextColumns } : prev))
      setPendingMoveIds((prev) => {
        const next = new Set(prev)
        next.add(applicationId)
        return next
      })
      setFeedback(null)

      try {
        const updated = await recruiterService.updateCandidateStage(
          applicationId,
          targetStageId,
          reason ? { reason, note: reason } : ''
        )

        // Reconcile with authoritative backend stageId & stageLabel
        const authoritativeStageId = updated?.currentStageId || targetStageId
        if (authoritativeStageId !== targetStageId) {
          setBoard((prev) => {
            if (!prev) return prev
            const reconciled = applyOptimisticMove(
              prev.columns,
              applicationId,
              authoritativeStageId
            )
            return { ...prev, columns: reconciled.nextColumns }
          })
        }

        showFeedback(
          'success',
          `${movedCard.candidateName} moved to ${updated?.stageLabel || movedCard.stageName}.`
        )
        onBoardChanged?.()
      } catch (err) {
        // Roll back card & column counts cleanly on 400/403/404/409/network error
        setBoard((prev) => (prev ? { ...prev, columns: previousColumns } : prev))
        showFeedback(
          'error',
          err?.message || 'Stage transition rejected. Candidate restored to previous stage.'
        )
      } finally {
        setPendingMoveIds((prev) => {
          const next = new Set(prev)
          next.delete(applicationId)
          return next
        })
      }
    },
    [pendingMoveIds, showFeedback, onBoardChanged]
  )

  const handleDragStart = (event) => {
    const appId = event.active?.id
    if (!appId) return
    for (const col of columnsRef.current) {
      const found = (col.candidates || []).find((c) => (c.applicationId || c.id) === appId)
      if (found) {
        setActiveCard(found)
        break
      }
    }
  }

  const handleDragEnd = (event) => {
    setActiveCard(null)
    const { active, over } = event
    if (!active || !over) return

    const applicationId = String(active.id)
    const targetStageId = String(over.id)
    const fromStageId = active.data?.current?.currentStageId

    if (!targetStageId || targetStageId === fromStageId) return

    const targetCol = columnsRef.current.find((c) => c.stageId === targetStageId)
    if (!targetCol) return

    // If dropping onto Rejected column, collect required rejection reason first
    if (targetCol.canonicalCategory === 'rejected') {
      setPendingRejectMove({
        applicationId,
        targetStageId,
        candidateName: active.data?.current?.candidateName || 'Candidate',
      })
      setRejectReason('')
      setRejectError(null)
      return
    }

    executeStageMove(applicationId, targetStageId)
  }

  const handleConfirmDropReject = async () => {
    if (!pendingRejectMove) return
    const trimmed = rejectReason.trim()
    if (trimmed.length < 3) {
      setRejectError('Please provide a rejection reason (at least 3 characters).')
      return
    }
    const { applicationId, targetStageId } = pendingRejectMove
    setPendingRejectMove(null)
    await executeStageMove(applicationId, targetStageId, { reason: trimmed })
  }

  // Atomic bulk move or bulk rejection via single POST /api/recruiter/candidates/bulk-stage request
  const executeBulkAction = useCallback(
    async (targetStageId, reason = '') => {
      const ids = Array.from(selectedIds)
      if (ids.length === 0 || bulkSubmitting) return

      const previousColumns = columnsRef.current
      const optimisticColumns = applyOptimisticBulkMove(previousColumns, ids, targetStageId)

      setBoard((prev) => (prev ? { ...prev, columns: optimisticColumns } : prev))
      setBulkSubmitting(true)
      setFeedback(null)

      try {
        const res = await recruiterService.bulkUpdateStage({
          applicationIds: ids,
          stage: targetStageId,
          reason,
          note: reason,
        })
        setSelectedIds(new Set())
        showFeedback(
          'success',
          `${res?.updatedCount ?? ids.length} candidate(s) moved to ${res?.stageLabel || targetStageId}.`
        )
        onBoardChanged?.()
      } catch (err) {
        // Backend bulk-stage is strictly atomic -> restore entire batch cleanly
        setBoard((prev) => (prev ? { ...prev, columns: previousColumns } : prev))
        showFeedback(
          'error',
          err?.message || 'Bulk stage update failed. All candidates restored to original stages.'
        )
      } finally {
        setBulkSubmitting(false)
      }
    },
    [selectedIds, bulkSubmitting, showFeedback, onBoardChanged]
  )

  const effectiveSearch = searchQuery || externalSearch
  const filteredColumns = useMemo(
    () =>
      filterKanbanColumns(board?.columns || [], {
        search: effectiveSearch,
        minMatchScore,
        skill: skillFilter,
      }),
    [board, effectiveSearch, minMatchScore, skillFilter]
  )

  const visibleCandidateCount = useMemo(
    () => filteredColumns.reduce((acc, col) => acc + col.count, 0),
    [filteredColumns]
  )

  if (!jobId && !initialBoard) {
    return (
      <Card className="p-8">
        <EmptyState
          icon={Users}
          title="Select a Job to Open the Kanban Board"
          description="Choose a specific job from the Job Filter dropdown above to view and manage candidates across that role's configured hiring pipeline."
        />
      </Card>
    )
  }

  if (loading) {
    return (
      <div className="flex gap-4 overflow-x-auto pb-2" data-testid="kanban-loading">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="w-72 min-w-[18rem] h-80 rounded-2xl" />
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <Card className="p-6 text-center space-y-3" data-testid="kanban-error">
        <AlertTriangle className="w-7 h-7 text-red-500 mx-auto" />
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          Unable to load Kanban Board
        </p>
        <p className="text-xs text-slate-500">{error}</p>
        <Button size="sm" variant="outline" leftIcon={RefreshCw} onClick={loadBoard}>
          Retry
        </Button>
      </Card>
    )
  }

  return (
    <div className="space-y-4" data-testid="kanban-board-root">
      {/* Board Header & Client-Side Filter Toolbar */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {board?.pipeline?.name || 'Hiring Pipeline Board'}
            </h3>
            <p className="text-xs text-slate-500">
              Showing {visibleCandidateCount} of {board?.totalCandidates ?? 0} candidate
              {(board?.totalCandidates ?? 0) === 1 ? '' : 's'} across {filteredColumns.length} stages
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search by Name */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Filter board by candidate name"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search candidate..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white w-44"
              />
            </div>

            {/* Skill Filter */}
            <div className="relative">
              <Filter className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Filter board by skill"
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
                placeholder="Skill (e.g. React)..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white w-36"
              />
            </div>

            {/* Min Match Score */}
            <div className="relative flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <select
                aria-label="Minimum match score"
                value={minMatchScore}
                onChange={(e) => setMinMatchScore(e.target.value)}
                className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value="">Any Match %</option>
                <option value="50">50%+ Match</option>
                <option value="70">70%+ Match</option>
                <option value="85">85%+ Match</option>
              </select>
            </div>

            <Button
              size="sm"
              variant="outline"
              leftIcon={RefreshCw}
              onClick={loadBoard}
              aria-label="Refresh Kanban board"
            >
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          data-testid={`kanban-feedback-${feedback.type}`}
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Bulk Action Toolbar (visible only when candidates selected) */}
      <BulkActionToolbar
        selectedCount={selectedIds.size}
        stages={board?.pipeline?.stages || []}
        submitting={bulkSubmitting}
        onBulkMove={(stageId) => executeBulkAction(stageId, '')}
        onBulkReject={(stageId, reason) => executeBulkAction(stageId, reason)}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      {/* Responsive Horizontally Scrollable Kanban Columns */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        accessibility={{ announcements }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div
          className="flex gap-4 overflow-x-auto pb-4 items-start"
          data-testid="kanban-columns-container"
        >
          {filteredColumns.map((col) => (
            <KanbanColumn
              key={col.stageId}
              column={col}
              selectedIds={selectedIds}
              pendingMoveIds={pendingMoveIds}
              onToggleSelect={handleToggleSelect}
              onInspectCandidate={onInspectCandidate}
            />
          ))}
        </div>

        <DragOverlay>
          {activeCard ? <CandidateKanbanCard candidate={activeCard} isOverlay={true} /> : null}
        </DragOverlay>
      </DndContext>

      {/* Rejection Reason Modal when dragging onto Rejected column */}
      <Modal
        isOpen={Boolean(pendingRejectMove)}
        onClose={() => setPendingRejectMove(null)}
        title="Reject Candidate Application"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Please enter a rejection reason before moving{' '}
            <strong className="text-slate-900 dark:text-white">
              {pendingRejectMove?.candidateName}
            </strong>{' '}
            to Rejected.
          </p>
          <Textarea
            label="Rejection Reason (Required)"
            value={rejectReason}
            onChange={(e) => {
              setRejectReason(e.target.value)
              if (rejectError) setRejectError(null)
            }}
            rows={3}
            placeholder="e.g. Skills did not align with current backend stack requirements..."
          />
          {rejectError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400 font-medium">
              {rejectError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingRejectMove(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmDropReject}>
              Confirm Rejection
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default KanbanBoard
