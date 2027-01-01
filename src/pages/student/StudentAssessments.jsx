import { useState, useEffect, useCallback } from 'react'
import {
  ClipboardCheck,
  Clock,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Send,
  Award,
  FileCode2,
  RefreshCw,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Skeleton,
  Textarea,
} from '../../components/ui'
import { studentService } from '../../services/studentService'

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'submitted', label: 'Submitted' },
  { id: 'graded', label: 'Graded' },
  { id: 'expired', label: 'Expired' },
]

function formatDueCountdown(dueAt) {
  if (!dueAt) return 'No deadline specified'
  const diffMs = new Date(dueAt).getTime() - Date.now()
  if (diffMs <= 0) return 'Deadline passed'
  const hours = Math.floor(diffMs / (1000 * 60 * 60))
  if (hours < 24) return `${hours}h remaining`
  const days = Math.ceil(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} remaining`
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function StudentAssessments() {
  const [activeTab, setActiveTab] = useState('all')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Per-card submission form state
  const [urlById, setUrlById] = useState({})
  const [notesById, setNotesById] = useState({})
  const [submittingId, setSubmittingId] = useState(null)
  const [formErrorById, setFormErrorById] = useState({})
  const [successMessage, setSuccessMessage] = useState(null)

  const loadAssessments = useCallback(async (statusFilter = activeTab) => {
    try {
      setLoading(true)
      setError(null)
      const res = await studentService.getAssessments({ status: statusFilter })
      setItems(res.assessments || [])
    } catch (err) {
      setError(err.message || 'Unable to load assigned assessments.')
    } finally {
      setLoading(false)
    }
  }, [activeTab])

  useEffect(() => {
    let active = true
    const run = async () => {
      try {
        setLoading(true)
        setError(null)
        const res = await studentService.getAssessments({ status: activeTab })
        if (active) setItems(res.assessments || [])
      } catch (err) {
        if (active) setError(err.message || 'Unable to load assigned assessments.')
      } finally {
        if (active) setLoading(false)
      }
    }
    run()
    return () => {
      active = false
    }
  }, [activeTab])

  const handleSubmitWork = async (e, item) => {
    e.preventDefault()
    const id = item.submissionId || item.id
    if (submittingId === id) return

    const rawUrl = (urlById[id] || '').trim()
    const rawNotes = (notesById[id] || '').trim()

    if (!rawUrl) {
      setFormErrorById((prev) => ({ ...prev, [id]: 'Please enter a valid submission URL.' }))
      return
    }
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setFormErrorById((prev) => ({ ...prev, [id]: 'Submission URL must start with http:// or https://.' }))
        return
      }
    } catch {
      setFormErrorById((prev) => ({ ...prev, [id]: 'Please enter a valid URL (e.g. GitHub repo, Figma, or doc link).' }))
      return
    }

    try {
      setSubmittingId(id)
      setFormErrorById((prev) => ({ ...prev, [id]: null }))
      setSuccessMessage(null)

      const updated = await studentService.submitAssessment(id, {
        submissionUrl: rawUrl,
        submissionNotes: rawNotes,
      })

      setItems((prev) =>
        prev.map((it) =>
          (it.submissionId || it.id) === id
            ? {
                ...it,
                status: 'submitted',
                submissionUrl: updated.submissionUrl || rawUrl,
                submissionNotes: updated.submissionNotes || rawNotes,
                submittedAt: updated.submittedAt || new Date().toISOString(),
              }
            : it
        )
      )
      setSuccessMessage(`Submitted "${item.title}" successfully!`)
    } catch (err) {
      setFormErrorById((prev) => ({
        ...prev,
        [id]: err.message || 'Failed to submit assessment.',
      }))
    } finally {
      setSubmittingId(null)
    }
  }

  return (
    <div className="space-y-6 pb-12" data-testid="student-assessments-page">
      <PageHeader
        title="My Assessments"
        subtitle="Review assigned coding challenges, design tasks, and case studies, submit work before deadlines, and inspect recruiter feedback."
        action={
          <Button
            size="sm"
            variant="outline"
            leftIcon={RefreshCw}
            onClick={() => loadAssessments(activeTab)}
          >
            Refresh
          </Button>
        }
      />

      {successMessage && (
        <div
          role="status"
          data-testid="student-assessment-success"
          className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div
        className="flex items-center gap-2 flex-wrap border-b border-slate-200 dark:border-slate-800 pb-3"
        role="tablist"
        aria-label="Assessment status filter"
      >
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4" data-testid="student-assessments-loading">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <Card className="p-8 text-center space-y-3" data-testid="student-assessments-error">
          <AlertTriangle className="w-7 h-7 text-red-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{error}</p>
          <Button size="sm" variant="outline" onClick={() => loadAssessments(activeTab)}>
            Try Again
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <Card className="py-12" data-testid="student-assessments-empty">
          <EmptyState
            icon={ClipboardCheck}
            title="No assessments in this category"
            description="When recruiters assign coding challenges, design tasks, or case studies for your applications, they will appear here."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const id = item.submissionId || item.id
            const isPending = item.status === 'assigned'
            const isSubmitted = item.status === 'submitted'
            const isGraded = item.status === 'graded'
            const isExpired = item.status === 'expired'

            return (
              <Card key={id} className="p-6 space-y-4" data-testid={`student-assessment-card-${id}`}>
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h3>
                      <Badge variant="neutral" className="capitalize">
                        {String(item.type || 'coding').replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {item.jobTitle}
                      {item.company ? ` · ${item.company}` : ''} · Passing score: {item.passingScore}/{item.maxScore}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isPending && (
                      <Badge variant="warning">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDueCountdown(item.dueAt)}
                        </span>
                      </Badge>
                    )}
                    {isSubmitted && <Badge variant="indigo">Submitted</Badge>}
                    {isGraded && (
                      <Badge variant={item.passed ? 'success' : 'error'}>
                        {item.passed ? 'Passed' : 'Not Passed'} ({item.score}/{item.maxScore})
                      </Badge>
                    )}
                    {isExpired && <Badge variant="error">Expired</Badge>}
                  </div>
                </div>

                {/* Instructions & Resource Links */}
                <div className="space-y-2 text-xs">
                  <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                    {item.instructions}
                  </p>
                  <p className="text-slate-400">
                    Due Date: <strong className="text-slate-700 dark:text-slate-200">{formatDate(item.dueAt)}</strong>
                  </p>

                  {Array.isArray(item.resourceLinks) && item.resourceLinks.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {item.resourceLinks.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-medium hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Resource Link</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {/* Pending: Submission Form */}
                {isPending && (
                  <form
                    onSubmit={(e) => handleSubmitWork(e, item)}
                    className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800"
                  >
                    <div className="space-y-1">
                      <label
                        htmlFor={`sub-url-${id}`}
                        className="text-xs font-semibold text-slate-700 dark:text-slate-200 block"
                      >
                        Submission URL (GitHub, Figma, Google Doc, or PDF link) *
                      </label>
                      <input
                        id={`sub-url-${id}`}
                        type="url"
                        value={urlById[id] || ''}
                        onChange={(e) => setUrlById((prev) => ({ ...prev, [id]: e.target.value }))}
                        placeholder="https://github.com/your-username/solution-repo"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>

                    <Textarea
                      label="Submission Notes (Optional)"
                      rows={2}
                      value={notesById[id] || ''}
                      onChange={(e) => setNotesById((prev) => ({ ...prev, [id]: e.target.value }))}
                      placeholder="Summarize your approach, setup steps, or tradeoffs..."
                    />

                    {formErrorById[id] && (
                      <p
                        role="alert"
                        data-testid={`submit-error-${id}`}
                        className="text-xs text-red-600 dark:text-red-400 font-medium"
                      >
                        {formErrorById[id]}
                      </p>
                    )}

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={submittingId === id}
                        leftIcon={Send}
                      >
                        {submittingId === id ? 'Submitting...' : 'Submit Assessment'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* Submitted Info */}
                {isSubmitted && (
                  <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 text-xs space-y-1">
                    <p className="font-semibold text-indigo-900 dark:text-indigo-200">
                      Submitted on {formatDate(item.submittedAt)} — Awaiting recruiter evaluation
                    </p>
                    {item.submissionUrl && (
                      <a
                        href={item.submissionUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline break-all"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span>{item.submissionUrl}</span>
                      </a>
                    )}
                  </div>
                )}

                {/* Graded Breakdown & Feedback */}
                {isGraded && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                        <Award className="w-4 h-4 text-indigo-500" />
                        <span>
                          Final Score: {item.score} / {item.maxScore}
                        </span>
                      </span>
                      <span className="text-slate-400">Graded on {formatDate(item.gradedAt)}</span>
                    </div>

                    {Array.isArray(item.rubricBreakdown) && item.rubricBreakdown.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-semibold text-slate-700 dark:text-slate-300">Rubric Breakdown</p>
                        {item.rubricBreakdown.map((r, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800"
                          >
                            <div>
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {r.criterion}
                              </span>
                              {r.comment && (
                                <span className="text-slate-400 ml-2">— {r.comment}</span>
                              )}
                            </div>
                            <span className="font-bold text-indigo-600 dark:text-indigo-400">
                              {r.score}/{r.maxScore}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {item.feedback && (
                      <div>
                        <p className="font-semibold text-slate-700 dark:text-slate-300">Recruiter Feedback</p>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{item.feedback}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Expired Notice */}
                {isExpired && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                    Submission window closed on {formatDate(item.dueAt)}. Expired assessments can no longer be submitted.
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default StudentAssessments
