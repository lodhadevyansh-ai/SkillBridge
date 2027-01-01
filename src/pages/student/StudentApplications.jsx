import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  PartyPopper,
  RefreshCw,
  Send,
  Sparkles,
  Video,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  MetricCard,
  Modal,
  PageHeader,
  SearchInput,
  Skeleton,
} from '../../components/ui'
import { applicationService } from '../../services/applicationService'
import { interviewService } from '../../services/interviewService'
import { useDebounce } from '../../hooks/useDebounce'
import {
  APPLICATION_STATUS,
  PROGRESSION_STAGES,
  APPLICATION_STATUS_LABELS,
  normalizeApplicationStatus,
  getApplicationStatusLabel,
  isTerminalStage,
} from '../../constants/applicationStatus'

export function StudentApplications() {
  // State
  const [applications, setApplications] = useState([])
  const [stats, setStats] = useState({
    total: 0,
    underReview: 0,
    shortlisted: 0,
    interviews: 0,
    selected: 0,
    rejected: 0,
    withdrawn: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filter & Search
  const [activeStatusFilter, setActiveStatusFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const debouncedSearch = useDebounce(searchQuery, 300)

  // Interactive selection & modal states
  const [selectedApp, setSelectedApp] = useState(null)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false)
  const [appToWithdraw, setAppToWithdraw] = useState(null)
  const [withdrawalReason, setWithdrawalReason] = useState('')
  const [withdrawing, setWithdrawing] = useState(false)
  const [actionSuccessMessage, setActionSuccessMessage] = useState(null)
  const [applicationInterviews, setApplicationInterviews] = useState([])
  const [interviewsLoading, setInterviewsLoading] = useState(false)
  const [interviewsError, setInterviewsError] = useState('')
  const [downloadingIcsId, setDownloadingIcsId] = useState(null)

  useEffect(() => {
    if (!selectedApp?.id) return undefined
    let active = true
    interviewService
      .getApplicationInterviews(selectedApp.id)
      .then((rounds) => {
        if (active) {
          setApplicationInterviews(Array.isArray(rounds) ? rounds : [])
          setInterviewsError('')
        }
      })
      .catch(() => {
        if (active) {
          setApplicationInterviews([])
          setInterviewsError('Unable to load interview rounds for this application.')
        }
      })
      .finally(() => {
        if (active) setInterviewsLoading(false)
      })
    return () => {
      active = false
    }
  }, [selectedApp?.id])

  const handleDownloadInterviewIcs = async (round) => {
    setDownloadingIcsId(round.id)
    try {
      await interviewService.downloadIcs(round.id, round.roundNumber)
    } catch (err) {
      setInterviewsError(err.message || 'Unable to download calendar invite.')
    } finally {
      setDownloadingIcsId(null)
    }
  }

  // Fetch applications from backend
  const loadApplications = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await applicationService.getApplications({
        status: activeStatusFilter !== 'all' ? activeStatusFilter : undefined,
        search: debouncedSearch.trim() || undefined,
      })
      setApplications(data.applications || [])
      if (data.stats) {
        setStats(data.stats)
      }
      if (data.applications?.length > 0 && !selectedApp) {
        setSelectedApp(data.applications[0])
      }
    } catch (err) {
      console.warn('Backend applications error:', err.message)
      setApplications([])
      setSelectedApp(null)
      setError('Unable to load applications at this time.')
    } finally {
      setLoading(false)
    }
  }

  // Fetch on mount or filter/search changes
  useEffect(() => {
    let isMounted = true
    applicationService
      .getApplications({
        status: activeStatusFilter !== 'all' ? activeStatusFilter : undefined,
        search: debouncedSearch.trim() || undefined,
      })
      .then((data) => {
        if (isMounted) {
          setApplications(data.applications || [])
          if (data.stats) setStats(data.stats)
          if (data.applications?.length > 0) {
            setSelectedApp((prev) =>
              prev ? data.applications.find((a) => a.id === prev.id) || data.applications[0] : data.applications[0]
            )
          } else {
            setSelectedApp(null)
          }
          setLoading(false)
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.warn('Backend applications error:', err.message)
          setApplications([])
          setSelectedApp(null)
          setLoading(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [activeStatusFilter, debouncedSearch])

  // Open Withdraw Dialog
  const handleOpenWithdraw = (e, app) => {
    e.stopPropagation()
    setAppToWithdraw(app)
    setWithdrawalReason('')
    setIsWithdrawModalOpen(true)
  }

  // Submit Withdrawal to Backend API
  const handleConfirmWithdraw = async () => {
    if (!appToWithdraw) return
    setWithdrawing(true)
    try {
      const res = await applicationService.withdrawApplication(
        appToWithdraw.id,
        withdrawalReason.trim() || 'Withdrawn by candidate'
      )
      if (res && res.success) {
        setActionSuccessMessage(`Application for ${appToWithdraw.role} at ${appToWithdraw.company} was withdrawn.`)
        // Optimistic state update
        setApplications((prev) =>
          prev.map((a) =>
            a.id === appToWithdraw.id
              ? {
                  ...a,
                  status: 'withdrawn',
                  statusLabel: 'Withdrawn',
                  latestUpdate: 'Withdrawn by candidate',
                }
              : a
          )
        )
        if (selectedApp?.id === appToWithdraw.id) {
          setSelectedApp((prev) => ({
            ...prev,
            status: 'withdrawn',
            statusLabel: 'Withdrawn',
            latestUpdate: 'Withdrawn by candidate',
          }))
        }
        setIsWithdrawModalOpen(false)
        setAppToWithdraw(null)
      }
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to withdraw application')
    } finally {
      setWithdrawing(false)
    }
  }

  // Check if an application is withdrawable (any active non-terminal stage)
  const isWithdrawable = (status) => !isTerminalStage(status)

  // Helper for status badge styling across all 9 canonical stages
  const getStatusBadge = (status, label) => {
    const s = normalizeApplicationStatus(status)
    const display = label || getApplicationStatusLabel(s)
    if (s === APPLICATION_STATUS.INTERVIEW) {
      return <Badge variant="interview">{display}</Badge>
    }
    if (s === APPLICATION_STATUS.OFFER || s === APPLICATION_STATUS.HIRED) {
      return <Badge variant="verified">{display}</Badge>
    }
    if (s === APPLICATION_STATUS.SCREENING) {
      return <Badge variant="in-review">{display}</Badge>
    }
    if (s === APPLICATION_STATUS.ASSESSMENT) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-900/60">
          {display}
        </span>
      )
    }
    if (s === APPLICATION_STATUS.SHORTLISTED) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-900/60">
          {display}
        </span>
      )
    }
    if (s === APPLICATION_STATUS.REJECTED) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200/80 dark:border-red-900/60">
          {display}
        </span>
      )
    }
    if (s === APPLICATION_STATUS.WITHDRAWN) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
          {display}
        </span>
      )
    }
    return <Badge variant="operational">{display}</Badge>
  }

  // Derive truthful 7-step progression from actual application status & stageHistory (never fabricating timestamps)
  const buildProgressionSteps = (app) => {
    const canonicalStatus = normalizeApplicationStatus(app?.status)
    const historyEntries = Array.isArray(app?.stageHistory) ? app.stageHistory : []

    const reachedMap = new Map()
    historyEntries.forEach((entry) => {
      const to = normalizeApplicationStatus(entry?.toStage)
      if (to && !reachedMap.has(to)) {
        reachedMap.set(to, entry.timestamp || null)
      }
    })

    const isRejected = canonicalStatus === APPLICATION_STATUS.REJECTED
    const isWithdrawn = canonicalStatus === APPLICATION_STATUS.WITHDRAWN
    const currentIdx = PROGRESSION_STAGES.indexOf(canonicalStatus)

    // For rejected/withdrawn, determine the last active stage reached from stageHistory (if any)
    let lastActiveIdx = 0
    if (isRejected || isWithdrawn) {
      historyEntries.forEach((entry) => {
        const fromIdx = PROGRESSION_STAGES.indexOf(normalizeApplicationStatus(entry?.fromStage))
        const toIdx = PROGRESSION_STAGES.indexOf(normalizeApplicationStatus(entry?.toStage))
        if (fromIdx > lastActiveIdx) lastActiveIdx = fromIdx
        if (toIdx > lastActiveIdx) lastActiveIdx = toIdx
      })
    }

    return PROGRESSION_STAGES.map((stageKey, idx) => {
      const rawTs = reachedMap.get(stageKey) || (stageKey === APPLICATION_STATUS.APPLIED ? app?.appliedAt : null)
      const formattedTs = rawTs
        ? new Date(rawTs).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        : stageKey === APPLICATION_STATUS.APPLIED && app?.appliedOn
        ? app.appliedOn
        : null

      const isCurrent = !isRejected && !isWithdrawn && canonicalStatus === stageKey
      const isCompleted = isRejected || isWithdrawn
        ? reachedMap.has(stageKey) || idx <= lastActiveIdx
        : currentIdx >= 0
        ? idx < currentIdx || (canonicalStatus === APPLICATION_STATUS.HIRED && idx === currentIdx)
        : false

      return {
        key: stageKey,
        label: APPLICATION_STATUS_LABELS[stageKey],
        completed: isCompleted,
        current: isCurrent,
        timestamp: formattedTs,
      }
    })
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* 1. Page Header */}
      <PageHeader
        title="Every application. One clear view."
        subtitle="Follow your progress, prepare for what's next, and keep your momentum."
        action={
          <Button
            variant="outline"
            leftIcon={Download}
            onClick={() => {
              const json = JSON.stringify(applications, null, 2)
              const blob = new Blob([json], { type: 'application/json' })
              const url = URL.createObjectURL(blob)
              const a = document.createElement('a')
              a.href = url
              a.download = `SkillBridge_Applications_${new Date().toISOString().slice(0, 10)}.json`
              a.click()
            }}
          >
            Export applications
          </Button>
        }
      />

      {/* Action Notification Alert */}
      {actionSuccessMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{actionSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccessMessage(null)}
            className="text-emerald-600 hover:text-emerald-800 p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Five Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
        <MetricCard
          title="Total applications"
          value={stats.total}
          subtitle="Across 18 companies"
          icon={Send}
        />
        <MetricCard
          title="Under review"
          value={stats.underReview}
          subtitle="Screening in progress"
          icon={Eye}
        />
        <MetricCard
          title="Shortlisted"
          value={stats.shortlisted}
          subtitle="Passed initial criteria"
          icon={Sparkles}
        />
        <MetricCard
          title="Interviews"
          value={stats.interviews}
          subtitle="Next on 28 Oct"
          icon={Video}
        />
        <MetricCard
          title="Selected"
          value={stats.selected}
          subtitle="Offers extended"
          icon={PartyPopper}
        />
      </div>

      {/* 3. Upcoming Interview Alert Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/80 dark:bg-[#1E1B4B]/50 border border-indigo-100 dark:border-indigo-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-center flex flex-col justify-center shrink-0 shadow-2xs">
            <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase">
              OCT
            </span>
            <span className="text-base font-extrabold text-slate-900 dark:text-white leading-none">
              28
            </span>
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              You have an interview coming up.
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              UX Research Intern at Notion · 11:00 AM IST · Google Meet
            </p>
          </div>
        </div>
        <a
          href="https://meet.google.com/sb-notion-priya"
          target="_blank"
          rel="noreferrer"
          className="shrink-0"
        >
          <Button size="sm">Prepare for interview →</Button>
        </a>
      </div>

      {/* 4. Applications Table Card */}
      <Card className="p-0 overflow-hidden shadow-xs">
        {/* Card Header & Search Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Your applications
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live statuses and history synced with employer review systems
              </p>
            </div>
            <div className="w-full sm:w-72">
              <SearchInput
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search by company or role..."
                className="w-full text-xs"
              />
            </div>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            {[
              { id: 'all', label: `All (${stats.total})` },
              { id: 'applied', label: 'Applied' },
              { id: 'in-review', label: `Under Review (${stats.underReview})` },
              { id: 'shortlisted', label: `Shortlisted (${stats.shortlisted})` },
              { id: 'interview', label: `Interview Scheduled (${stats.interviews})` },
              { id: 'selected', label: `Selected (${stats.selected})` },
              { id: 'rejected', label: `Rejected (${stats.rejected})` },
              { id: 'withdrawn', label: `Withdrawn (${stats.withdrawn})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeStatusFilter === tab.id
                    ? 'bg-indigo-600 text-white font-semibold shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table Body / Loading / Empty State */}
        {loading ? (
          <div className="p-6 space-y-4">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ) : error ? (
          <div className="p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
            <p className="text-xs text-slate-600 dark:text-slate-300">{error}</p>
            <Button size="sm" leftIcon={RefreshCw} onClick={loadApplications}>
              Retry
            </Button>
          </div>
        ) : applications.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No applications found"
              description="No submissions match your active filter criteria. Try adjusting your search query or status filter."
              actionLabel="Clear filters"
              onAction={() => {
                setActiveStatusFilter('all')
                setSearchQuery('')
              }}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-5">Opportunity</th>
                  <th className="py-3 px-5">Applied On</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5">Latest Update</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {applications.map((app) => (
                  <tr
                    key={app.id}
                    onClick={() => {
                      setSelectedApp(app)
                      setIsDetailModalOpen(true)
                    }}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer ${
                      selectedApp?.id === app.id ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                    }`}
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold flex items-center justify-center text-xs border border-slate-200/60 dark:border-slate-700/60 shrink-0">
                          {app.logo || app.company[0]}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {app.role}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {app.company} · {app.stipend || 'Competitive'}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">
                      {app.appliedOn}
                    </td>

                    <td className="py-3.5 px-5">
                      {getStatusBadge(app.status, app.statusLabel)}
                    </td>

                    <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {app.latestUpdate}
                    </td>

                    <td className="py-3.5 px-5 text-right">
                      <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedApp(app)
                            setIsDetailModalOpen(true)
                          }}
                          className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          View details →
                        </button>

                        {isWithdrawable(app.status) && (
                          <button
                            type="button"
                            onClick={(e) => handleOpenWithdraw(e, app)}
                            className="text-[11px] text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors px-1.5 py-0.5 rounded cursor-pointer"
                            title="Withdraw application"
                          >
                            Withdraw
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* 5. "Your Journey with [Company]" Bottom Card */}
      {selectedApp && (
        <Card className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Application Progression
              </span>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                Your journey with {selectedApp.company}
              </h3>
              <p className="text-xs text-slate-500">
                {selectedApp.role} · Applied on {selectedApp.appliedOn}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {getStatusBadge(selectedApp.status, selectedApp.statusLabel)}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsDetailModalOpen(true)}
              >
                Full details
              </Button>
            </div>
          </div>

          {/* Phase 3.1: 7-Step Recruitment Progress Stepper */}
          <div
            className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5"
            data-testid="student-pipeline-stepper"
          >
            {buildProgressionSteps(selectedApp).map((step) => (
              <div
                key={step.key}
                data-stage={step.key}
                data-state={step.current ? 'current' : step.completed ? 'completed' : 'pending'}
                className={`p-3 rounded-xl border text-xs transition-all ${
                  step.current
                    ? 'border-indigo-500 dark:border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/60 text-slate-900 dark:text-white shadow-sm ring-1 ring-indigo-500/20'
                    : step.completed
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400 bg-white dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="flex items-center gap-1.5 font-bold min-w-0">
                    {step.completed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : step.current ? (
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">{step.label}</span>
                  </div>
                </div>
                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {step.current
                    ? 'Current stage'
                    : step.completed
                    ? 'Completed'
                    : 'Pending'}
                </div>
                {step.timestamp && (
                  <div className="text-[10px] text-slate-400 mt-0.5">{step.timestamp}</div>
                )}
              </div>
            ))}
          </div>

          {/* Terminal Outcome Banner for Rejected / Withdrawn */}
          {normalizeApplicationStatus(selectedApp.status) === APPLICATION_STATUS.REJECTED && (
            <div
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-200 flex items-start gap-2.5"
              data-testid="student-rejected-banner"
            >
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Application Concluded — Rejected</p>
                {selectedApp.rejectionReason ? (
                  <p className="text-[11px] mt-0.5 opacity-90">
                    Feedback: {selectedApp.rejectionReason}
                  </p>
                ) : (
                  <p className="text-[11px] mt-0.5 opacity-90">
                    This application is closed and no longer active in the hiring pipeline.
                  </p>
                )}
              </div>
            </div>
          )}

          {normalizeApplicationStatus(selectedApp.status) === APPLICATION_STATUS.WITHDRAWN && (
            <div
              className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5"
              data-testid="student-withdrawn-banner"
            >
              <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Application Withdrawn</p>
                <p className="text-[11px] mt-0.5 opacity-90">
                  You withdrew this application. Withdrawn applications cannot be reopened by recruiters.
                </p>
              </div>
            </div>
          )}

          {/* Phase 3.5: Multi-Round Interview Schedule (Student-safe: no recruiter feedback) */}
          <div
            className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
            data-testid="student-interview-rounds"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <Video className="w-4 h-4 text-indigo-500" />
                <span>Scheduled Interview Rounds ({applicationInterviews.length})</span>
              </div>
            </div>

            {interviewsError && (
              <div role="alert" className="text-xs text-red-600 dark:text-red-300">
                {interviewsError}
              </div>
            )}

            {interviewsLoading ? (
              <p className="text-xs text-slate-400">Loading interview schedule...</p>
            ) : applicationInterviews.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No interview rounds scheduled yet for this application.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {applicationInterviews.map((round) => (
                  <div
                    key={round.id}
                    data-testid={`student-interview-card-${round.roundNumber}`}
                    className="p-3.5 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        Round {round.roundNumber}: {round.roundName}
                      </span>
                      <Badge variant={round.status === 'cancelled' ? 'destructive' : 'interview'}>
                        {round.status}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {round.scheduledAt
                        ? new Date(round.scheduledAt).toLocaleString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: round.timezone || 'UTC',
                          })
                        : 'TBD'}{' '}
                      ({round.timezone || 'UTC'}) · {round.durationMinutes || 45} min · {round.mode}
                    </p>
                    {round.instructions && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {round.instructions}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {round.meetingLink && (
                        <a
                          href={round.meetingLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Join Meeting</span>
                        </a>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={Download}
                        disabled={downloadingIcsId === round.id}
                        onClick={() => handleDownloadInterviewIcs(round)}
                      >
                        {downloadingIcsId === round.id
                          ? 'Downloading...'
                          : 'Add to Calendar (.ics)'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* 6. Detailed Application Modal with Status History */}
      {selectedApp && (
        <Modal
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          title={selectedApp.role}
          subtitle={`${selectedApp.company} · Application Overview`}
          size="lg"
        >
          <div className="space-y-5 text-xs">
            {/* Header Information Strip */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 font-bold flex items-center justify-center text-sm border border-slate-200 dark:border-slate-700">
                  {selectedApp.logo || selectedApp.company[0]}
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    {selectedApp.company}
                  </h4>
                  <p className="text-slate-500 text-[11px]">
                    Applied on {selectedApp.appliedOn}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {getStatusBadge(selectedApp.status, selectedApp.statusLabel)}
              </div>
            </div>

            {/* Quick Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                  Attached Resume
                </span>
                <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200 mt-1">
                  <FileText className="w-3.5 h-3.5 text-indigo-500" />
                  <span className="truncate">{selectedApp.resumeName || 'Resume.pdf'}</span>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                  Match Rating
                </span>
                <div className="flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400 mt-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{selectedApp.matchScore || 90}% Profile Synergy</span>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                  Compensation
                </span>
                <div className="font-medium text-slate-800 dark:text-slate-200 mt-1">
                  {selectedApp.stipend || 'Competitive'}
                </div>
              </div>
            </div>

            {/* Application Status History Log */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h5 className="font-bold text-slate-900 dark:text-white text-xs">
                Status History & Activity Logs
              </h5>
              <div className="space-y-2">
                {(selectedApp.history || [
                  {
                    status: 'Applied',
                    date: selectedApp.appliedOn,
                    note: 'Application submitted directly via SkillBridge',
                  },
                  {
                    status: selectedApp.statusLabel || selectedApp.status,
                    date: selectedApp.appliedOn,
                    note: selectedApp.latestUpdate || 'Status update logged',
                  },
                ]).map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3 text-[11px]"
                  >
                    <div className="space-y-0.5">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {item.status}
                      </span>
                      <p className="text-slate-500 dark:text-slate-400">{item.note}</p>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">{item.date}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Candidate Cover Letter Note (if exists) */}
            {selectedApp.coverLetter && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h5 className="font-bold text-slate-900 dark:text-white text-xs">
                  Your Note to Hiring Team
                </h5>
                <p className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300 text-[11px] italic leading-relaxed">
                  &ldquo;{selectedApp.coverLetter}&rdquo;
                </p>
              </div>
            )}

            {/* Modal Footer Controls */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <div>
                {isWithdrawable(selectedApp.status) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 border-red-200 dark:border-red-900"
                    onClick={() => {
                      setIsDetailModalOpen(false)
                      handleOpenWithdraw(null, selectedApp)
                    }}
                  >
                    Withdraw Application
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Link to={`/student/jobs/${selectedApp.jobId}`}>
                  <Button variant="outline" size="sm" rightIcon={ExternalLink}>
                    View Job Posting
                  </Button>
                </Link>
                <Button size="sm" onClick={() => setIsDetailModalOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* 7. Confirm Withdrawal Modal */}
      <Modal
        isOpen={isWithdrawModalOpen}
        onClose={() => {
          if (!withdrawing) setIsWithdrawModalOpen(false)
        }}
        title="Withdraw Application"
        subtitle={`Confirm withdrawal for ${appToWithdraw?.role} at ${appToWithdraw?.company}`}
        size="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Are you sure you want to withdraw this application? Once withdrawn, the employer will be notified and your submission will be archived.
          </p>

          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1 text-[11px]">
              Reason for withdrawal (Optional)
            </label>
            <input
              type="text"
              value={withdrawalReason}
              onChange={(e) => setWithdrawalReason(e.target.value)}
              placeholder="e.g. Accepted another offer, scheduling conflict..."
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              variant="outline"
              size="sm"
              disabled={withdrawing}
              onClick={() => setIsWithdrawModalOpen(false)}
            >
              Keep Application
            </Button>
            <Button
              size="sm"
              disabled={withdrawing}
              onClick={handleConfirmWithdraw}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {withdrawing ? 'Withdrawing...' : 'Confirm Withdrawal'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
