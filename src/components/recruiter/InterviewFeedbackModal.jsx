import { useState } from 'react'
import { AlertCircle, Award, CheckCircle2, Star } from 'lucide-react'
import { Button, Modal, Select } from '../ui'
import { interviewService } from '../../services/interviewService'

const DEFAULT_CRITERIA = [
  { criterion: 'Technical', score: 4, comment: '' },
  { criterion: 'Problem Solving', score: 4, comment: '' },
  { criterion: 'Communication', score: 4, comment: '' },
]

const RECOMMENDATION_OPTIONS = [
  { value: 'strong_hire', label: 'Strong Hire' },
  { value: 'hire', label: 'Hire' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'no_hire', label: 'No Hire' },
]

export function InterviewFeedbackModal({ isOpen, onClose, interview, onSubmitted }) {
  const initialCriteria =
    interview?.feedback &&
    Array.isArray(interview.feedback.criteriaScores) &&
    interview.feedback.criteriaScores.length > 0
      ? interview.feedback.criteriaScores.map((c) => ({
          criterion: c.criterion,
          score: Number(c.score) || 3,
          comment: c.comment || '',
        }))
      : DEFAULT_CRITERIA.map((c) => ({ ...c }))

  const [criteriaScores, setCriteriaScores] = useState(initialCriteria)
  const [overallRating, setOverallRating] = useState(
    interview?.feedback ? Number(interview.feedback.overallRating) || 4 : 4
  )
  const [recommendation, setRecommendation] = useState(
    interview?.feedback?.recommendation || 'hire'
  )
  const [summary, setSummary] = useState(interview?.feedback?.summary || '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (!interview) return null

  const updateCriterion = (index, field, value) => {
    setCriteriaScores((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    for (const item of criteriaScores) {
      const numeric = Number(item.score)
      if (!item.criterion.trim()) {
        setError('Every evaluation criterion must have a name.')
        return
      }
      if (!Number.isInteger(numeric) || numeric < 1 || numeric > 5) {
        setError(`Score for ${item.criterion} must be an integer between 1 and 5.`)
        return
      }
    }

    const numericOverall = Number(overallRating)
    if (Number.isNaN(numericOverall) || numericOverall < 1 || numericOverall > 5) {
      setError('Overall rating must be between 1 and 5.')
      return
    }

    if (!summary.trim() || summary.trim().length < 5) {
      setError('Please provide a written evaluation summary (at least 5 characters).')
      return
    }

    setSubmitting(true)
    try {
      const updated = await interviewService.submitFeedback(interview.id, {
        criteriaScores: criteriaScores.map((c) => ({
          criterion: c.criterion.trim(),
          score: Number(c.score),
          comment: (c.comment || '').trim(),
        })),
        overallRating: numericOverall,
        recommendation,
        summary: summary.trim(),
      })
      if (onSubmitted) onSubmitted(updated)
      onClose()
    } catch (err) {
      setError(err.message || 'Failed to save interview scorecard.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Interview Scorecard — Round ${interview.roundNumber}`}
      subtitle={`${interview.roundName} · Internal recruiter evaluation (never shown to candidates)`}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs" data-testid="interview-feedback-form">
        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-semibold">
            <Award className="w-4 h-4 text-indigo-500" />
            <span>Structured Rubric Criteria (1 = Weak, 5 = Exceptional)</span>
          </div>

          {criteriaScores.map((item, idx) => (
            <div
              key={item.criterion}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor={`criterion-score-${idx}`}
                  className="font-semibold text-slate-800 dark:text-slate-100"
                >
                  {item.criterion}
                </label>
                <div className="flex items-center gap-2">
                  <Star className="w-3.5 h-3.5 text-amber-500" />
                  <input
                    id={`criterion-score-${idx}`}
                    aria-label={`${item.criterion} score`}
                    type="number"
                    min={1}
                    max={5}
                    step={1}
                    value={item.score}
                    onChange={(e) => updateCriterion(idx, 'score', Number(e.target.value))}
                    className="w-16 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-center font-semibold"
                  />
                  <span className="text-slate-400">/ 5</span>
                </div>
              </div>
              <input
                type="text"
                aria-label={`${item.criterion} comment`}
                placeholder={`Notes on ${item.criterion.toLowerCase()}...`}
                value={item.comment}
                onChange={(e) => updateCriterion(idx, 'comment', e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label
              htmlFor="overall-rating-input"
              className="block font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Overall Rating (1–5) *
            </label>
            <input
              id="overall-rating-input"
              aria-label="Overall Rating"
              type="number"
              min={1}
              max={5}
              step={0.5}
              value={overallRating}
              onChange={(e) => setOverallRating(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="recommendation-select"
              className="block font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Hiring Recommendation *
            </label>
            <Select
              id="recommendation-select"
              aria-label="Hiring Recommendation"
              value={recommendation}
              onChange={(e) => setRecommendation(e.target.value)}
              options={RECOMMENDATION_OPTIONS}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="feedback-summary-input"
            className="block font-semibold text-slate-700 dark:text-slate-200 mb-1"
          >
            Written Summary *
          </label>
          <textarea
            id="feedback-summary-input"
            aria-label="Written Summary"
            rows={4}
            placeholder="Summarize candidate strengths, gaps, and hiring justification..."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            leftIcon={CheckCircle2}
            disabled={submitting}
          >
            {submitting
              ? 'Saving...'
              : interview.feedback
              ? 'Update Scorecard'
              : 'Submit Scorecard'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
