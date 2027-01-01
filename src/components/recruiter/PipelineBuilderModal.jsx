import { useState, useMemo } from 'react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  GripVertical,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Lock,
} from 'lucide-react'
import { Button, Input, Modal, Badge } from '../ui'
import {
  PIPELINE_CANONICAL_CATEGORIES,
  STAGE_COLOR_PRESETS,
  createDefaultClientStages,
} from '../../constants/pipelineDefaults'

function SortableStageRow({
  stage,
  index,
  total,
  allStages,
  onUpdate,
  onMoveUp,
  onMoveDown,
  onRequestDelete,
  confirmDeleteId,
  onConfirmDelete,
  onCancelDelete,
}) {
  const key = stage.stageId || stage.tempId
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: key,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const toggleAllowedNext = (targetKey) => {
    const current = Array.isArray(stage.allowedNextStageIds) ? stage.allowedNextStageIds : []
    const next = current.includes(targetKey)
      ? current.filter((id) => id !== targetKey)
      : [...current, targetKey]
    onUpdate(key, { allowedNextStageIds: next })
  }

  const isConfirmingDelete = confirmDeleteId === key

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`pipeline-stage-row-${key}`}
      className={`p-3.5 rounded-xl border transition-all bg-white dark:bg-slate-900/80 ${
        isDragging
          ? 'border-indigo-500 shadow-lg opacity-90 z-10'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Drag Handle */}
        <button
          type="button"
          aria-label={`Drag to reorder ${stage.name || 'stage'}`}
          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="w-4 h-4" />
        </button>

        {/* Order + Color Dot */}
        <span
          className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center shrink-0"
          style={{ backgroundColor: stage.color || '#6366F1' }}
        >
          {index + 1}
        </span>

        {/* Stage Name */}
        <div className="flex-1 min-w-[150px]">
          <input
            type="text"
            aria-label={`Stage name ${index + 1}`}
            value={stage.name}
            onChange={(e) => onUpdate(key, { name: e.target.value })}
            placeholder="Stage name (e.g. Portfolio Review)"
            className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>

        {/* Canonical Category */}
        <div className="w-40">
          <select
            aria-label={`Canonical category ${index + 1}`}
            value={stage.canonicalCategory}
            onChange={(e) => onUpdate(key, { canonicalCategory: e.target.value })}
            className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            {PIPELINE_CANONICAL_CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        {/* Color Swatches */}
        <input
          type="color"
          aria-label={`Stage color ${index + 1}`}
          value={stage.color || '#6366F1'}
          onChange={(e) => onUpdate(key, { color: e.target.value })}
          className="w-7 h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700 bg-transparent"
        />

        {/* Auto-Notify Toggle */}
        <button
          type="button"
          onClick={() => onUpdate(key, { autoNotifyCandidate: !stage.autoNotifyCandidate })}
          title={stage.autoNotifyCandidate ? 'Auto-notify candidate enabled' : 'Auto-notify disabled'}
          aria-label={`Toggle candidate notification for ${stage.name}`}
          className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
            stage.autoNotifyCandidate
              ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-800 text-slate-400'
          }`}
        >
          {stage.autoNotifyCandidate ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
        </button>

        {/* Terminal Flag Toggle */}
        <button
          type="button"
          onClick={() =>
            onUpdate(key, {
              isTerminal: !stage.isTerminal,
              allowedNextStageIds: !stage.isTerminal ? [] : stage.allowedNextStageIds,
            })
          }
          title={stage.isTerminal ? 'Terminal stage' : 'Mark as terminal stage'}
          aria-label={`Toggle terminal flag for ${stage.name}`}
          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
            stage.isTerminal
              ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
              : 'border-slate-200 dark:border-slate-800 text-slate-500'
          }`}
        >
          <Lock className="w-3 h-3" />
          <span>{stage.isTerminal ? 'Terminal' : 'Active'}</span>
        </button>

        {/* Keyboard-accessible Move Up / Down */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            aria-label={`Move ${stage.name} up`}
            onClick={() => onMoveUp(index)}
            className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            aria-label={`Move ${stage.name} down`}
            onClick={() => onMoveDown(index)}
            className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Delete Stage */}
        <button
          type="button"
          aria-label={`Delete ${stage.name}`}
          onClick={() => onRequestDelete(key)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Inline Delete Confirmation */}
      {isConfirmingDelete && (
        <div
          className="mt-2.5 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-2 text-xs text-red-800 dark:text-red-200"
          data-testid={`confirm-delete-${key}`}
        >
          <span>
            Delete <strong>{stage.name}</strong>? Stages with active candidates cannot be deleted unless candidates are migrated first.
          </span>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" onClick={onCancelDelete}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" onClick={() => onConfirmDelete(key)}>
              Confirm Delete
            </Button>
          </div>
        </div>
      )}

      {/* Allowed Next Stages Selector (for non-terminal stages) */}
      {!stage.isTerminal && (
        <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Allowed Next:
          </span>
          {allStages
            .filter((other) => (other.stageId || other.tempId) !== key)
            .map((other) => {
              const targetKey = other.stageId || other.tempId
              const checked = (stage.allowedNextStageIds || []).includes(targetKey)
              return (
                <button
                  key={targetKey}
                  type="button"
                  onClick={() => toggleAllowedNext(targetKey)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    checked
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600'
                  }`}
                >
                  {other.name || 'Untitled'}
                </button>
              )
            })}
        </div>
      )}
    </div>
  )
}

export function PipelineBuilderModal({
  isOpen,
  onClose,
  initialPipeline = null,
  onSave,
  showSaveAsTemplateOption = false,
  title = 'Customize Hiring Pipeline',
}) {
  const initialStages = useMemo(() => {
    if (initialPipeline?.stages?.length) {
      return initialPipeline.stages
        .slice()
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((s, idx) => ({
          ...s,
          order: idx,
          allowedNextStageIds: Array.isArray(s.allowedNextStageIds) ? [...s.allowedNextStageIds] : [],
        }))
    }
    return createDefaultClientStages()
  }, [initialPipeline])

  const [name, setName] = useState(initialPipeline?.name || 'Custom Hiring Pipeline')
  const [stages, setStages] = useState(initialStages)
  const [saveAsTemplate, setSaveAsTemplate] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [validationError, setValidationError] = useState(null)
  const [saving, setSaving] = useState(false)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = (event) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setStages((prev) => {
      const oldIndex = prev.findIndex((s) => (s.stageId || s.tempId) === active.id)
      const newIndex = prev.findIndex((s) => (s.stageId || s.tempId) === over.id)
      if (oldIndex === -1 || newIndex === -1) return prev
      return arrayMove(prev, oldIndex, newIndex).map((st, idx) => ({ ...st, order: idx }))
    })
  }

  const handleMoveUp = (index) => {
    if (index <= 0) return
    setStages((prev) =>
      arrayMove(prev, index, index - 1).map((st, idx) => ({ ...st, order: idx }))
    )
  }

  const handleMoveDown = (index) => {
    setStages((prev) => {
      if (index >= prev.length - 1) return prev
      return arrayMove(prev, index, index + 1).map((st, idx) => ({ ...st, order: idx }))
    })
  }

  const handleUpdateStage = (key, patch) => {
    setValidationError(null)
    setStages((prev) =>
      prev.map((s) => ((s.stageId || s.tempId) === key ? { ...s, ...patch } : s))
    )
  }

  const handleAddStage = () => {
    setValidationError(null)
    const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const color = STAGE_COLOR_PRESETS[stages.length % STAGE_COLOR_PRESETS.length]
    // Insert right before terminal stages if any exist
    const firstTerminalIdx = stages.findIndex((s) => s.isTerminal)
    const insertIdx = firstTerminalIdx === -1 ? stages.length : firstTerminalIdx

    const newStage = {
      tempId,
      name: 'New Custom Stage',
      canonicalCategory: 'screening',
      order: insertIdx,
      color,
      isTerminal: false,
      allowedNextStageIds: [],
      autoNotifyCandidate: true,
    }

    setStages((prev) => {
      const next = [...prev]
      next.splice(insertIdx, 0, newStage)
      return next.map((st, idx) => ({ ...st, order: idx }))
    })
  }

  const handleConfirmDelete = (key) => {
    setValidationError(null)
    setConfirmDeleteId(null)
    setStages((prev) =>
      prev
        .filter((s) => (s.stageId || s.tempId) !== key)
        .map((st, idx) => ({
          ...st,
          order: idx,
          allowedNextStageIds: (st.allowedNextStageIds || []).filter((ref) => ref !== key),
        }))
    )
  }

  const validateLocal = () => {
    if (!name.trim() || name.trim().length < 2) {
      return 'Pipeline name must be at least 2 characters.'
    }
    if (stages.length < 2) {
      return 'Pipeline must contain at least 2 stages.'
    }
    if (stages.some((s) => !s.name || !s.name.trim())) {
      return 'Every stage must have a non-empty name.'
    }
    const hasInitial = stages.some((s) => !s.isTerminal && s.canonicalCategory === 'applied')
    if (!hasInitial) {
      return "Pipeline must include at least one non-terminal stage mapped to 'Applied'."
    }
    const hasTerminal = stages.some((s) => s.isTerminal)
    if (!hasTerminal) {
      return 'Pipeline must include at least one terminal stage (e.g. Hired or Rejected).'
    }
    return null
  }

  const handleSaveClick = async () => {
    const errMsg = validateLocal()
    if (errMsg) {
      setValidationError(errMsg)
      return
    }

    const payload = {
      name: name.trim(),
      stages: stages.map((st, idx) => ({
        ...(st.stageId ? { stageId: st.stageId } : {}),
        ...(st.tempId ? { tempId: st.tempId } : {}),
        name: st.name.trim(),
        canonicalCategory: st.canonicalCategory,
        order: idx,
        color: st.color || '#6366F1',
        isTerminal: Boolean(st.isTerminal),
        allowedNextStageIds: st.isTerminal ? [] : st.allowedNextStageIds || [],
        autoNotifyCandidate: st.autoNotifyCandidate !== false,
      })),
    }

    try {
      setSaving(true)
      setValidationError(null)
      await onSave(payload, {
        saveAsTemplate,
        templateName: templateName.trim() || payload.name,
      })
      onClose()
    } catch (err) {
      setValidationError(err?.message || 'Failed to save pipeline configuration.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={() => !saving && onClose()} title={title} size="xl">
      <div className="space-y-4" data-testid="pipeline-builder-modal">
        {validationError && (
          <div
            role="alert"
            data-testid="pipeline-builder-error"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1">
            <Input
              label="Pipeline Name"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                if (validationError) setValidationError(null)
              }}
              placeholder="e.g. Backend Engineering Pipeline"
            />
          </div>
          <Button type="button" variant="outline" size="sm" leftIcon={Plus} onClick={handleAddStage}>
            Add Stage
          </Button>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Drag handles or use arrow buttons to reorder stages. Every custom stage maps to a canonical category so analytics remain consistent.
        </p>

        <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext
              items={stages.map((s) => s.stageId || s.tempId)}
              strategy={verticalListSortingStrategy}
            >
              {stages.map((stage, idx) => (
                <SortableStageRow
                  key={stage.stageId || stage.tempId}
                  stage={stage}
                  index={idx}
                  total={stages.length}
                  allStages={stages}
                  onUpdate={handleUpdateStage}
                  onMoveUp={handleMoveUp}
                  onMoveDown={handleMoveDown}
                  onRequestDelete={(k) => setConfirmDeleteId(k)}
                  confirmDeleteId={confirmDeleteId}
                  onConfirmDelete={handleConfirmDelete}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>

        {showSaveAsTemplateOption && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={saveAsTemplate}
                onChange={(e) => setSaveAsTemplate(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Save this customized pipeline as a reusable company template</span>
            </label>
            {saveAsTemplate && (
              <Input
                label="Template Name"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder={name || 'Reusable Pipeline Template'}
              />
            )}
          </div>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
          <Badge variant="neutral">{stages.length} stages configured</Badge>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={handleSaveClick}
              leftIcon={CheckCircle2}
            >
              {saving ? 'Saving...' : 'Save Pipeline'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export default PipelineBuilderModal
