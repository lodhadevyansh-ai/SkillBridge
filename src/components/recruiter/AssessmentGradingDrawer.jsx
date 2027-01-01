import { useState } from 'react'
import { ExternalLink, Plus, Trash2, CheckCircle2, AlertTriangle, Award } from 'lucide-react'
import { Button, Input, Modal, Textarea, Badge } from '../ui'
import { recruiterService } from '../../services/recruiterService'

export function AssessmentGradingDrawer({
  isOpen,
  onClose,
  submission,
  onGraded,
}) {
  const maxScore = submission?.maxScore ?? 100
  const passingScore = submission?.passingScore ?? 60

  const [score, setScore] = useState(submission?.score ?? '')
  const [feedback, setFeedback] = useState(submission?.feedback || '')
  const [rubric, setRubric] = useState(
    Array.isArray(submission?.rubricBreakdown) && submission.rubricBreakdown.length > 0
      ? submission.rubricBreakdown
      : [{ criterion: 'Technical Quality', score: 0, maxScore: 5, comment: '' }]
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [resultInfo, setResultInfo] = useState(null)

  if (!submission) return null

  const numericScore = score === '' ? null : Number(score)
  const previewPassed =
    numericScore !== null && Number.isFinite(numericScore) ? numericScore >= passingScore : null

  const handleAddCriterion = () => {
    setRubric((prev) => [...prev, { criterion: '', score: 0, maxScore: 5, comment: '' }])
  }

  const handleUpdateCriterion = (idx, patch) => {
    setRubric((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)))
  }

  const handleRemoveCriterion = (idx) => {
    setRubric((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSubmitGrade = async (e) => {
    e.preventDefault()
    setError(null)

    const num = Number(score)
    if (score === '' || !Number.isFinite(num) || num < 0 || num > maxScore) {
      setError(`Score must be a number between 0 and ${maxScore}.`)
      return
    }

    const cleanedRubric = rubric
      .filter((r) => r.criterion && r.criterion.trim())
      .map((r) => ({
        criterion: r.criterion.trim(),
        score: Number(r.score || 0),
        maxScore: Math.max(1, Number(r.maxScore || 5)),
        comment: String(r.comment || '').trim(),
      }))

    try {
      setSubmitting(true)
      const res = await recruiterService.gradeSubmission(submission.id, {
        score: num,
        rubricBreakdown: cleanedRubric,
        feedback: feedback.trim(),
      })
      setResultInfo({
        passed: res.submission?.passed,
        autoAdvanceResult: res.autoAdvanceResult,
        message: res.message,
      })
      onGraded?.(res)
    } catch (err) {
      setError(err.message || 'Failed to submit grade.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={`Evaluate Submission — ${submission.candidateName || 'Candidate'}`}
      size="lg"
    >
      <div className="space-y-4" data-testid="assessment-grading-drawer">
        {/* Submission Summary */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 dark:text-white">
              {submission.assessmentTitle}
            </span>
            <Badge variant="neutral">
              Pass: {passingScore}/{maxScore}
            </Badge>
          </div>

          {submission.submissionUrl && (
            <a
              href={submission.submissionUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline break-all"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{submission.submissionUrl}</span>
            </a>
          )}

          {submission.submissionNotes && (
            <p className="text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
              {submission.submissionNotes}
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            data-testid="grading-drawer-error"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {resultInfo && (
          <div
            role="status"
            data-testid="grading-drawer-result"
            className={`p-3 rounded-xl border text-xs space-y-1 ${
              resultInfo.autoAdvanceResult?.warning
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{resultInfo.message}</span>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmitGrade} className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-44">
              <Input
                label={`Score (0 – ${maxScore}) *`}
                type="number"
                min={0}
                max={maxScore}
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder={`e.g. ${passingScore}`}
              />
            </div>

            {previewPassed !== null && (
              <div className="pb-2">
                <Badge variant={previewPassed ? 'success' : 'error'}>
                  {previewPassed ? 'Will Pass' : 'Below Passing Score'}
                </Badge>
              </div>
            )}
          </div>

          {/* Rubric Evaluation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Rubric Breakdown
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                leftIcon={Plus}
                onClick={handleAddCriterion}
              >
                Add Criterion
              </Button>
            </div>

            <div className="space-y-2">
              {rubric.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800"
                >
                  <input
                    type="text"
                    aria-label={`Rubric criterion ${idx + 1}`}
                    value={item.criterion}
                    onChange={(e) => handleUpdateCriterion(idx, { criterion: e.target.value })}
                    placeholder="Criterion (e.g. Code Quality)"
                    className="col-span-5 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    aria-label={`Rubric score ${idx + 1}`}
                    min={0}
                    max={item.maxScore}
                    value={item.score}
                    onChange={(e) => handleUpdateCriterion(idx, { score: Number(e.target.value) })}
                    className="col-span-2 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    aria-label={`Rubric max ${idx + 1}`}
                    min={1}
                    value={item.maxScore}
                    onChange={(e) => handleUpdateCriterion(idx, { maxScore: Number(e.target.value) })}
                    className="col-span-2 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    aria-label={`Rubric comment ${idx + 1}`}
                    value={item.comment}
                    onChange={(e) => handleUpdateCriterion(idx, { comment: e.target.value })}
                    placeholder="Comment"
                    className="col-span-2 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    aria-label={`Remove criterion ${idx + 1}`}
                    onClick={() => handleRemoveCriterion(idx)}
                    className="col-span-1 text-slate-400 hover:text-red-500 flex justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <Textarea
            label="Recruiter Feedback"
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Share constructive feedback on strengths and areas for improvement..."
          />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
              Close
            </Button>
            <Button type="submit" disabled={submitting || Boolean(resultInfo)} leftIcon={Award}>
              {submitting ? 'Submitting Grade...' : 'Submit Grade'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  )
}

export default AssessmentGradingDrawer
