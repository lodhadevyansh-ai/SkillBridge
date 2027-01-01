import { memo } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { Lock } from 'lucide-react'
import { CandidateKanbanCard } from './CandidateKanbanCard'

export const KanbanColumn = memo(function KanbanColumn({
  column,
  selectedIds,
  pendingMoveIds,
  onToggleSelect,
  onInspectCandidate,
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: column.stageId,
    data: {
      stageId: column.stageId,
      stageName: column.name,
      canonicalCategory: column.canonicalCategory,
      isTerminal: Boolean(column.isTerminal),
    },
  })

  const candidates = Array.isArray(column.candidates) ? column.candidates : []

  return (
    <section
      ref={setNodeRef}
      data-testid={`kanban-column-${column.stageId}`}
      aria-label={`${column.name} stage column, ${candidates.length} candidates`}
      className={`flex flex-col w-72 min-w-[18rem] max-w-[18rem] rounded-2xl border transition-all bg-slate-50/70 dark:bg-slate-900/40 ${
        isOver
          ? 'border-indigo-500 ring-2 ring-indigo-500/25 bg-indigo-50/40 dark:bg-indigo-950/30'
          : 'border-slate-200/80 dark:border-slate-800'
      }`}
    >
      {/* Column Header */}
      <div className="p-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: column.color || '#6366F1' }}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {column.name}
            </h3>
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">
              {column.canonicalCategory}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {column.isTerminal && (
            <span
              title="Terminal stage"
              className="text-slate-400"
              aria-label="Terminal stage"
            >
              <Lock className="w-3 h-3" />
            </span>
          )}
          <span
            data-testid={`kanban-col-count-${column.stageId}`}
            className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
          >
            {candidates.length}
          </span>
        </div>
      </div>

      {/* Candidate Cards List */}
      <div className="p-2.5 space-y-2.5 flex-1 min-h-[14rem] max-h-[65vh] overflow-y-auto">
        {candidates.length === 0 ? (
          <div
            data-testid={`kanban-empty-${column.stageId}`}
            className="h-28 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center px-3 text-[11px] text-slate-400"
          >
            <span>No candidates in {column.name}</span>
            <span className="text-[10px] opacity-75 mt-0.5">Drop a card here to move</span>
          </div>
        ) : (
          candidates.map((cand) => {
            const appId = cand.applicationId || cand.id
            return (
              <CandidateKanbanCard
                key={appId}
                candidate={cand}
                isSelected={selectedIds.has(appId)}
                isPending={pendingMoveIds.has(appId)}
                onToggleSelect={onToggleSelect}
                onInspectCandidate={onInspectCandidate}
              />
            )
          })
        )}
      </div>
    </section>
  )
})

export default KanbanColumn
