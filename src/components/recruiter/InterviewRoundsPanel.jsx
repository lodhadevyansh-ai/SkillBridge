import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  History,
  Plus,
  RefreshCw,
  Star,
  Users,
  Video,
} from 'lucide-react'
import { Badge, Button, Card, Select } from '../ui'
import { interviewService } from '../../services/interviewService'
import { InterviewFeedbackModal } from './InterviewFeedbackModal'

const MODE_OPTIONS = [
  { value: 'video', label: 'Video Call' },
  { value: 'in-person', label: 'In-Person' },
  { value: 'phone', label: 'Phone Screen' },
]

const TIMEZONE_OPTIONS = [
  { value: 'UTC', label: 'UTC' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
]

const RECOMMENDATION_LABELS = {
  strong_hire: 'Strong Hire',
  hire: 'Hire',
  neutral: 'Neutral',
  no_hire: 'No Hire',
}

function getStatusBadgeVariant(status) {
  if (status === 'completed') return 'verified'
  if (status === 'rescheduled') return 'warning'
  if (status === 'cancelled' || status === 'no_show') return 'destructive'
  return 'interview'
}

function formatScheduledDisplay(isoString, timezone = 'UTC') {
  if (!isoString) return 'TBD'
  try {
    const d = new Date(isoString)
    return d.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: timezone,
    })
  } catch {
    return isoString
  }
}

export function InterviewRoundsPanel({ applicationId, candidateName = 'Candidate', onUpdated }) {
  const [rounds, setRounds] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  // Schedule form state
  const [showScheduleForm, setShowScheduleForm] = useState(false)
  const [roundNumber, setRoundNumber] = useState(1)
  const [roundName, setRoundName] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [timezone, setTimezone] = useState('UTC')
  const [durationMinutes, setDurationMinutes] = useState(45)
  const [mode, setMode] = useState('video')
  const [meetingLink, setMeetingLink] = useState('')
  const [instructions, setInstructions] = useState('')
  const [interviewerName, setInterviewerName] = useState('')
  const [interviewerEmail, setInterviewerEmail] = useState('')
  const [interviewerRole, setInterviewerRole] = useState('')
  const [formError, setFormError] = useState('')
  const [conflictAlert, setConflictAlert] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Reschedule state
  const [rescheduleTarget, setRescheduleTarget] = useState(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleTime, setRescheduleTime] = useState('')
  const [rescheduleDuration, setRescheduleDuration] = useState(45)
  const [rescheduleTimezone, setRescheduleTimezone] = useState('UTC')
  const [rescheduleReason, setRescheduleReason] = useState('')
  const [rescheduleError, setRescheduleError] = useState('')
  const [rescheduling, setRescheduling] = useState(false)

  // Feedback modal state
  const [feedbackInterview, setFeedbackInterview] = useState(null)

  const loadRounds = async () => {
    if (!applicationId) return
    setLoading(true)
    setError('')
    try {
      const list = await interviewService.getApplicationInterviews(applicationId)
      setRounds(list)
      const nextNum =
        list.length > 0 ? Math.max(...list.map((r) => Number(r.roundNumber) || 0)) + 1 : 1
      setRoundNumber(nextNum)
    } catch (err) {
      setError(err.message || 'Unable to load interview rounds.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!applicationId) return undefined
    let active = true
    interviewService
      .getApplicationInterviews(applicationId)
      .then((list) => {
        if (!active) return
        setRounds(list)
        setError('')
        const nextNum =
          list.length > 0 ? Math.max(...list.map((r) => Number(r.roundNumber) || 0)) + 1 : 1
        setRoundNumber(nextNum)
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load interview rounds.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [applicationId])

  const handleScheduleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    setConflictAlert('')
    setSuccessMsg('')

    if (!roundName.trim() || roundName.trim().length < 2) {
      setFormError('Round name is required (at least 2 characters).')
      return
    }
    if (!date || !time) {
      setFormError('Interview date and time are required.')
      return
    }
    const isoDate = new Date(`${date}T${time}:00Z`)
    if (Number.isNaN(isoDate.getTime())) {
      setFormError('Please provide a valid date and time.')
      return
    }

    const interviewers = interviewerName.trim()
      ? [
          {
            name: interviewerName.trim(),
            email: interviewerEmail.trim(),
            role: interviewerRole.trim(),
          },
        ]
      : []

    setSubmitting(true)
    try {
      const created = await interviewService.scheduleInterview({
        applicationId,
        roundNumber: Number(roundNumber) || 1,
        roundName: roundName.trim(),
        scheduledAt: isoDate.toISOString(),
        durationMinutes: Number(durationMinutes) || 45,
        timezone,
        mode,
        meetingLink: meetingLink.trim(),
        instructions: instructions.trim(),
        interviewers,
      })

      setRounds((prev) =>
        [...prev, created].sort((a, b) => a.roundNumber - b.roundNumber)
      )
      setSuccessMsg(`Round ${created.roundNumber} (${created.roundName}) scheduled successfully.`)
      setShowScheduleForm(false)
      setRoundName('')
      setMeetingLink('')
      setInstructions('')
      setInterviewerName('')
      setInterviewerEmail('')
      setInterviewerRole('')
      setRoundNumber((created.roundNumber || 1) + 1)
      if (onUpdated) onUpdated(created)
    } catch (err) {
      if (err.code === 'INTERVIEW_SCHEDULE_CONFLICT') {
        // Preserve all form inputs so recruiter can adjust the time slot
        setConflictAlert(err.message)
      } else {
        setFormError(err.message || 'Failed to schedule interview round.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const openReschedule = (round) => {
    setRescheduleTarget(round)
    const d = new Date(round.scheduledAt)
    if (!Number.isNaN(d.getTime())) {
      setRescheduleDate(d.toISOString().slice(0, 10))
      setRescheduleTime(d.toISOString().slice(11, 16))
    } else {
      setRescheduleDate('')
      setRescheduleTime('')
    }
    setRescheduleDuration(round.durationMinutes || 45)
    setRescheduleTimezone(round.timezone || 'UTC')
    setRescheduleReason('')
    setRescheduleError('')
  }

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault()
    if (!rescheduleTarget) return
    setRescheduleError('')

    if (!rescheduleDate || !rescheduleTime) {
      setRescheduleError('New date and time are required.')
      return
    }
    if (!rescheduleReason.trim() || rescheduleReason.trim().length < 2) {
      setRescheduleError('Please provide a reason for rescheduling.')
      return
    }

    const isoDate = new Date(`${rescheduleDate}T${rescheduleTime}:00Z`)
    if (Number.isNaN(isoDate.getTime())) {
      setRescheduleError('Please provide a valid date and time.')
      return
    }

    setRescheduling(true)
    try {
      const updated = await interviewService.rescheduleInterview(rescheduleTarget.id, {
        scheduledAt: isoDate.toISOString(),
        durationMinutes: Number(rescheduleDuration) || 45,
        timezone: rescheduleTimezone,
        reason: rescheduleReason.trim(),
      })
      setRounds((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      setSuccessMsg(`Round ${updated.roundNumber} rescheduled successfully.`)
      setRescheduleTarget(null)
      if (onUpdated) onUpdated(updated)
    } catch (err) {
      setRescheduleError(err.message || 'Failed to reschedule interview.')
    } finally {
      setRescheduling(false)
    }
  }

  const handleFeedbackSubmitted = (updatedInterview) => {
    setRounds((prev) =>
      prev.map((r) => (r.id === updatedInterview.id ? updatedInterview : r))
    )
    setSuccessMsg(`Scorecard saved for Round ${updatedInterview.roundNumber}.`)
    if (onUpdated) onUpdated(updatedInterview)
  }

  const handleDownloadIcs = async (round) => {
    try {
      await interviewService.downloadIcs(round.id, round.roundNumber)
    } catch (err) {
      setError(err.message || 'Unable to download calendar file.')
    }
  }

  return (
    <Card className="p-6 space-y-4" data-testid="interview-rounds-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Multi-Round Interviews ({rounds.length})
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            leftIcon={RefreshCw}
            onClick={loadRounds}
            disabled={loading}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant="primary"
            leftIcon={Plus}
            onClick={() => {
              setShowScheduleForm((prev) => !prev)
              setFormError('')
              setConflictAlert('')
            }}
          >
            {showScheduleForm ? 'Close Form' : 'Schedule Round'}
          </Button>
        </div>
      </div>

      {successMsg && (
        <div
          role="status"
          className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Schedule New Interview Round Form */}
      {showScheduleForm && (
        <form
          onSubmit={handleScheduleSubmit}
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
          data-testid="schedule-round-form"
        >
          <h4 className="font-bold text-slate-900 dark:text-white">
            Schedule New Round for {candidateName}
          </h4>

          {conflictAlert && (
            <div
              role="alert"
              data-testid="interview-conflict-alert"
              className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Scheduling Conflict Detected</p>
                <p className="mt-0.5">{conflictAlert}</p>
              </div>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="round-number-input" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Round #
              </label>
              <input
                id="round-number-input"
                aria-label="Round Number"
                type="number"
                min={1}
                max={20}
                value={roundNumber}
                onChange={(e) => setRoundNumber(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="round-name-input" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Round Name *
              </label>
              <input
                id="round-name-input"
                aria-label="Round Name"
                type="text"
                placeholder="e.g. Technical Deep Dive, System Design"
                value={roundName}
                onChange={(e) => setRoundName(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="interview-date-input" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Date (UTC) *
              </label>
              <input
                id="interview-date-input"
                aria-label="Interview Date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="interview-time-input" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Time (UTC) *
              </label>
              <input
                id="interview-time-input"
                aria-label="Interview Time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label htmlFor="interview-duration-input" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Duration (min)
              </label>
              <input
                id="interview-duration-input"
                aria-label="Duration Minutes"
                type="number"
                min={5}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="interview-timezone-select" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Timezone
              </label>
              <Select
                id="interview-timezone-select"
                aria-label="Timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                options={TIMEZONE_OPTIONS}
              />
            </div>
            <div>
              <label htmlFor="interview-mode-select" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Mode
              </label>
              <Select
                id="interview-mode-select"
                aria-label="Interview Mode"
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                options={MODE_OPTIONS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="interview-link-input" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Meeting Link (Optional)
            </label>
            <input
              id="interview-link-input"
              aria-label="Meeting Link"
              type="url"
              placeholder="https://meet.google.com/..."
              value={meetingLink}
              onChange={(e) => setMeetingLink(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              aria-label="Interviewer Name"
              placeholder="Interviewer Name"
              value={interviewerName}
              onChange={(e) => setInterviewerName(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <input
              type="email"
              aria-label="Interviewer Email"
              placeholder="Interviewer Email"
              value={interviewerEmail}
              onChange={(e) => setInterviewerEmail(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <input
              type="text"
              aria-label="Interviewer Role"
              placeholder="Interviewer Role"
              value={interviewerRole}
              onChange={(e) => setInterviewerRole(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div>
            <label htmlFor="interview-instructions-input" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Instructions
            </label>
            <textarea
              id="interview-instructions-input"
              aria-label="Instructions"
              rows={2}
              placeholder="Preparation notes or topics to cover..."
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 resize-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowScheduleForm(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? 'Scheduling...' : 'Confirm Interview Round'}
            </Button>
          </div>
        </form>
      )}

      {/* Rounds List */}
      {loading ? (
        <div className="text-xs text-slate-500 py-4">Loading interview rounds...</div>
      ) : rounds.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
          No interview rounds scheduled yet. Click &ldquo;Schedule Round&rdquo; to create Round 1.
        </div>
      ) : (
        <div className="space-y-3">
          {rounds.map((round) => (
            <div
              key={round.id}
              data-testid={`interview-round-${round.roundNumber}`}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 dark:text-white">
                      Round {round.roundNumber}: {round.roundName}
                    </span>
                    <Badge variant={getStatusBadgeVariant(round.status)}>{round.status}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatScheduledDisplay(round.scheduledAt, round.timezone)} ({round.timezone}) · {round.durationMinutes} min
                    </span>
                    <span className="inline-flex items-center gap-1 capitalize">
                      <Video className="w-3 h-3" />
                      {round.mode}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={Download}
                    onClick={() => handleDownloadIcs(round)}
                  >
                    .ics
                  </Button>
                  {round.status !== 'cancelled' && round.status !== 'completed' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openReschedule(round)}
                    >
                      Reschedule
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={Star}
                    onClick={() => setFeedbackInterview(round)}
                  >
                    {round.feedback ? 'Edit Scorecard' : 'Add Feedback'}
                  </Button>
                </div>
              </div>

              {round.interviewers?.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-600 dark:text-slate-300">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {round.interviewers.map((iv, idx) => (
                    <span
                      key={`${iv.name}-${idx}`}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800"
                    >
                      {iv.name}
                      {iv.role ? ` (${iv.role})` : ''}
                    </span>
                  ))}
                </div>
              )}

              {round.meetingLink && (
                <div>
                  <a
                    href={round.meetingLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Join Meeting Link</span>
                  </a>
                </div>
              )}

              {/* Inline Reschedule Form */}
              {rescheduleTarget?.id === round.id && (
                <form
                  onSubmit={handleRescheduleSubmit}
                  className="p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 space-y-2.5"
                  data-testid="reschedule-round-form"
                >
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    Reschedule Round {round.roundNumber}
                  </p>
                  {rescheduleError && (
                    <div role="alert" className="text-red-600 dark:text-red-300 font-medium">
                      {rescheduleError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="date"
                      aria-label="New Date"
                      value={rescheduleDate}
                      onChange={(e) => setRescheduleDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="time"
                      aria-label="New Time"
                      value={rescheduleTime}
                      onChange={(e) => setRescheduleTime(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="number"
                      aria-label="New Duration"
                      min={5}
                      max={480}
                      value={rescheduleDuration}
                      onChange={(e) => setRescheduleDuration(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <input
                    type="text"
                    aria-label="Reschedule Reason"
                    placeholder="Reason for rescheduling *"
                    value={rescheduleReason}
                    onChange={(e) => setRescheduleReason(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setRescheduleTarget(null)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" variant="primary" disabled={rescheduling}>
                      {rescheduling ? 'Saving...' : 'Save Reschedule'}
                    </Button>
                  </div>
                </form>
              )}

              {/* Reschedule History */}
              {round.rescheduleHistory?.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <History className="w-3 h-3" />
                    <span>Reschedule History ({round.rescheduleHistory.length})</span>
                  </div>
                  {round.rescheduleHistory.map((h, idx) => (
                    <p key={idx} className="text-[11px] text-slate-500 dark:text-slate-400">
                      Moved from {formatScheduledDisplay(h.previousScheduledAt, round.timezone)} to{' '}
                      {formatScheduledDisplay(h.newScheduledAt, round.timezone)} — {h.reason}
                    </p>
                  ))}
                </div>
              )}

              {/* Submitted Recruiter Scorecard */}
              {round.feedback && (
                <div
                  className="p-3 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 space-y-2"
                  data-testid={`round-scorecard-${round.roundNumber}`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-indigo-900 dark:text-indigo-200">
                      Recruiter Scorecard · Overall {round.feedback.overallRating}/5
                    </span>
                    <Badge variant="verified">
                      {RECOMMENDATION_LABELS[round.feedback.recommendation] ||
                        round.feedback.recommendation}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {round.feedback.criteriaScores?.map((c) => (
                      <span
                        key={c.criterion}
                        className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900 text-[11px]"
                      >
                        {c.criterion}: <strong>{c.score}/5</strong>
                      </span>
                    ))}
                  </div>
                  {round.feedback.summary && (
                    <p className="text-[11px] text-slate-700 dark:text-slate-300">
                      {round.feedback.summary}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <InterviewFeedbackModal
        key={feedbackInterview?.id || 'feedback-modal'}
        isOpen={Boolean(feedbackInterview)}
        onClose={() => setFeedbackInterview(null)}
        interview={feedbackInterview}
        onSubmitted={handleFeedbackSubmitted}
      />
    </Card>
  )
}
