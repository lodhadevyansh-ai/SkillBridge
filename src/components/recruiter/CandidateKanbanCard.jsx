import { memo } from 'react'
import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Calendar, Sparkles, Loader2, Eye } from 'lucide-react'
import { Badge } from '../ui'

function getInitials(name) {
  return String(name || 'C')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function formatAppliedDate(iso) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const CandidateKanbanCard = memo(function CandidateKanbanCard({
  candidate,
  isSelected = false,
  isPending = false,
  onToggleSelect,
  onInspectCandidate,
  isOverlay = false,
}) {
  const appId = candidate.applicationId || candidate.id
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: appId,
    disabled: isPending || isOverlay,
    data: {
      applicationId: appId,
      currentStageId: candidate.currentStageId,
      candidateName: candidate.candidateName,
    },
  })

  const style =
    !isOverlay && transform
      ? {
          transform: CSS.Translate.toString(transform),
        }
      : undefined

  const appliedStr = formatAppliedDate(candidate.appliedAt)
  const skills = Array.isArray(candidate.topSkills) ? candidate.topSkills : []

  return (
    <article
      ref={isOverlay ? undefined : setNodeRef}
      style={style}
      data-testid={`kanban-card-${appId}`}
      aria-label={`Candidate ${candidate.candidateName}, stage ${candidate.stageName}`}
      className={`p-3 rounded-xl border bg-white dark:bg-slate-900 transition-all select-none ${
        isDragging
          ? 'opacity-40 border-indigo-400 shadow-lg'
          : isSelected
          ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm'
          : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-2xs'
      } ${isOverlay ? 'shadow-xl ring-2 ring-indigo-500/30 cursor-grabbing' : ''}`}
    >
      {/* Top Row: Selection Checkbox + Drag Handle + Match Badge */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          {!isOverlay && (
            <input
              type="checkbox"
              checked={isSelected}
              disabled={isPending}
              aria-label={`Select ${candidate.candidateName}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onToggleSelect?.(appId)}
              className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            />
          )}

          <button
            type="button"
            disabled={isPending}
            aria-label={`Drag ${candidate.candidateName} to another stage`}
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-grab active:cursor-grabbing disabled:opacity-40"
            {...(isOverlay ? {} : attributes)}
            {...(isOverlay ? {} : listeners)}
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {isPending && (
            <Loader2
              className="w-3.5 h-3.5 text-indigo-500 animate-spin"
              aria-label="Updating stage"
            />
          )}
          {typeof candidate.matchScore === 'number' && (
            <Badge variant="match" className="text-[10px] py-0 px-1.5">
              <span className="inline-flex items-center gap-0.5">
                <Sparkles className="w-2.5 h-2.5" />
                {candidate.matchScore}%
              </span>
            </Badge>
          )}
        </div>
      </div>

      {/* Candidate Identity */}
      <div className="flex items-center gap-2.5 mb-2">
        {candidate.avatarUrl ? (
          <img
            src={candidate.avatarUrl}
            alt={candidate.candidateName}
            className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center shrink-0">
            {getInitials(candidate.candidateName)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
            {candidate.candidateName}
          </h4>
          {candidate.college && (
            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {candidate.college}
            </p>
          )}
        </div>
      </div>

      {/* Top Skills */}
      {skills.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2.5">
          {skills.slice(0, 3).map((sk) => (
            <span
              key={sk}
              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300"
            >
              {sk}
            </span>
          ))}
          {skills.length > 3 && (
            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-400">
              +{skills.length - 3}
            </span>
          )}
        </div>
      )}

      {/* Footer: Applied Date & Inspect Action */}
      <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Calendar className="w-3 h-3" />
          <span>{appliedStr || 'Recently applied'}</span>
        </span>

        {!isOverlay && onInspectCandidate && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onInspectCandidate(candidate)
            }}
            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded px-1 cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            <span>Details</span>
          </button>
        )}
      </div>
    </article>
  )
})

export default CandidateKanbanCard
