import { useState } from 'react'
import { Plus, Trash2, Send, CheckCircle2, AlertTriangle, ClipboardList } from 'lucide-react'
import { Button, Input, Modal, Select, Textarea, Badge } from '../ui'
import { recruiterService } from '../../services/recruiterService'

const ASSESSMENT_TYPE_OPTIONS = [
  { value: 'coding', label: 'Coding Challenge' },
  { value: 'design', label: 'Design Exercise' },
  { value: 'case_study', label: 'Case Study' },
  { value: 'mcq', label: 'Multiple Choice (MCQ)' },
]

export function AssessmentManagerModal({
  isOpen,
  onClose,
  jobId,
  existingAssessments = [],
  candidates = [],
  initialSelectedApplicationIds = [],
  onAssessmentCreated,
  onAssessmentAssigned,
}) {
  const [mode, setMode] = useState(existingAssessments.length > 0 && initialSelectedApplicationIds.length > 0 ? 'assign' : 'create')

  // Create form state
  const [title, setTitle] = useState('')
  const [type, setType] = useState('coding')
  const [instructions, setInstructions] = useState('')
  const [resourceLinkInput, setResourceLinkInput] = useState('')
  const [resourceLinks, setResourceLinks] = useState([])
  const [maxScore, setMaxScore] = useState(100)
  const [passingScore, setPassingScore] = useState(60)
  const [defaultDeadlineDays, setDefaultDeadlineDays] = useState(5)
  const [autoAdvanceOnPass, setAutoAdvanceOnPass] = useState(true)

  // Assign form state
  const [selectedAssessmentId, setSelectedAssessmentId] = useState(existingAssessments[0]?.id || '')
  const [selectedAppIds, setSelectedAppIds] = useState(() => new Set(initialSelectedApplicationIds))
  const [deadlineDays, setDeadlineDays] = useState(5)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(null)

  const handleAddResourceLink = () => {
    const trimmed = resourceLinkInput.trim()
    if (!trimmed) return
    try {
      const parsed = new URL(trimmed)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError('Resource link must start with http:// or https://')
        return
      }
    } catch {
      setError('Please enter a valid resource URL.')
      return
    }
    setError(null)
    if (!resourceLinks.includes(trimmed)) {
      setResourceLinks((prev) => [...prev, trimmed])
    }
    setResourceLinkInput('')
  }

  const handleCreateSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    const maxNum = Number(maxScore)
    const passNum = Number(passingScore)
    const daysNum = Number(defaultDeadlineDays)

    if (title.trim().length < 3) {
      setError('Assessment title must be at least 3 characters.')
      return
    }
    if (instructions.trim().length < 10) {
      setError('Instructions must be at least 10 characters.')
      return
    }
    if (!Number.isFinite(maxNum) || maxNum <= 0) {
      setError('Maximum score must be a positive number.')
      return
    }
    if (!Number.isFinite(passNum) || passNum < 0 || passNum > maxNum) {
      setError('Passing score must be between 0 and max score.')
      return
    }

    try {
      setSubmitting(true)
      const created = await recruiterService.createAssessment({
        jobId,
        title: title.trim(),
        type,
        instructions: instructions.trim(),
        resourceLinks,
        maxScore: maxNum,
        passingScore: passNum,
        defaultDeadlineDays: Math.max(1, Math.round(daysNum || 5)),
        autoAdvanceOnPass: Boolean(autoAdvanceOnPass),
      })
      setSuccess(`Assessment "${created.title}" created successfully.`)
      setSelectedAssessmentId(created.id)
      onAssessmentCreated?.(created)
      setTitle('')
      setInstructions('')
      setResourceLinks([])
    } catch (err) {
      setError(err.message || 'Failed to create assessment.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleCandidate = (appId) => {
    setSelectedAppIds((prev) => {
      const next = new Set(prev)
      if (next.has(appId)) next.delete(appId)
      else next.add(appId)
      return next
    })
  }

  const handleAssignSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    const assessmentId = selectedAssessmentId || existingAssessments[0]?.id
    if (!assessmentId) {
      setError('Please select an assessment to assign.')
      return
    }
    const appIds = Array.from(selectedAppIds)
    if (appIds.length === 0) {
      setError('Please select at least one candidate application.')
      return
    }

    try {
      setSubmitting(true)
      const result = await recruiterService.assignAssessment(assessmentId, {
        applicationIds: appIds,
        deadlineDays: Number(deadlineDays) || 5,
      })
      setSuccess(`Assigned to ${result.assignedCount} candidate(s).`)
      onAssessmentAssigned?.(result)
      setSelectedAppIds(new Set())
    } catch (err) {
      setError(err.message || 'Failed to assign assessment.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title="Assessment Management"
      size="lg"
    >
      <div className="space-y-4" data-testid="assessment-manager-modal">
        {/* Mode Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
          <button
            type="button"
            onClick={() => {
              setMode('create')
              setError(null)
              setSuccess(null)
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'create'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Create Assessment
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('assign')
              setError(null)
              setSuccess(null)
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              mode === 'assign'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Assign to Candidates ({existingAssessments.length})
          </button>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="assessment-modal-error"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            data-testid="assessment-modal-success"
            className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        {mode === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Assessment Title *"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Frontend React Coding Challenge"
              />
              <Select
                label="Assessment Type *"
                value={type}
                onChange={(e) => setType(e.target.value)}
                options={ASSESSMENT_TYPE_OPTIONS}
              />
            </div>

            <Textarea
              label="Instructions & Deliverables *"
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Describe the task, evaluation criteria, and expected submission link (GitHub repo, Figma, or doc URL)..."
            />

            {/* Resource Links */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                Resource Links (Optional)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  aria-label="Resource link URL"
                  value={resourceLinkInput}
                  onChange={(e) => setResourceLinkInput(e.target.value)}
                  placeholder="https://github.com/org/starter-template"
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
                <Button type="button" size="sm" variant="outline" leftIcon={Plus} onClick={handleAddResourceLink}>
                  Add
                </Button>
              </div>
              {resourceLinks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {resourceLinks.map((url) => (
                    <span
                      key={url}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      <span className="max-w-[220px] truncate">{url}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${url}`}
                        onClick={() => setResourceLinks((prev) => prev.filter((u) => u !== url))}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Input
                label="Max Score"
                type="number"
                min={1}
                max={1000}
                value={maxScore}
                onChange={(e) => setMaxScore(e.target.value)}
              />
              <Input
                label="Passing Score"
                type="number"
                min={0}
                max={1000}
                value={passingScore}
                onChange={(e) => setPassingScore(e.target.value)}
              />
              <Input
                label="Default Deadline (Days)"
                type="number"
                min={1}
                max={60}
                value={defaultDeadlineDays}
                onChange={(e) => setDefaultDeadlineDays(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAdvanceOnPass}
                onChange={(e) => setAutoAdvanceOnPass(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Automatically advance candidate to Interview stage when score ≥ passing score</span>
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
                Close
              </Button>
              <Button type="submit" disabled={submitting} leftIcon={ClipboardList}>
                {submitting ? 'Creating...' : 'Create Assessment'}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleAssignSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Select
                  label="Select Assessment *"
                  value={selectedAssessmentId}
                  onChange={(e) => setSelectedAssessmentId(e.target.value)}
                  options={existingAssessments.map((a) => ({
                    value: a.id,
                    label: `${a.title} (${a.type}, pass: ${a.passingScore}/${a.maxScore})`,
                  }))}
                />
              </div>
              <Input
                label="Deadline (Days)"
                type="number"
                min={1}
                max={60}
                value={deadlineDays}
                onChange={(e) => setDeadlineDays(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                Select Candidates ({selectedAppIds.size} selected)
              </span>
              {candidates.length === 0 ? (
                <p className="text-xs text-slate-500 p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                  No eligible candidates found for this job.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
                  {candidates.map((c) => {
                    const appId = c.applicationId || c.id
                    return (
                      <label
                        key={appId}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 text-xs cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedAppIds.has(appId)}
                            onChange={() => handleToggleCandidate(appId)}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {c.candidateName}
                          </span>
                        </div>
                        <Badge variant="neutral">{c.stageLabel || c.stage || c.status}</Badge>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
                Close
              </Button>
              <Button type="submit" disabled={submitting} leftIcon={Send}>
                {submitting ? 'Assigning...' : 'Assign Assessment'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  )
}

export default AssessmentManagerModal
