import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  GitBranch,
  Layers,
  Play,
  RefreshCw,
  Sparkles,
  UserPlus,
} from 'lucide-react'
import { Badge, Button, Card, EmptyState, PageHeader, Skeleton } from '../../components/ui'
import { studentService } from '../../services/studentService'
import { profileService } from '../../services/profileService'

const DEFAULT_ROLES = [
  'Frontend Developer',
  'Backend Developer',
  'Full Stack Developer',
  'Data Scientist',
  'Machine Learning Engineer',
  'DevOps Engineer',
  'Mobile Developer',
  'UI/UX Designer',
  'Product Manager',
  'Cybersecurity Engineer',
  'QA Automation Engineer',
]

export function StudentSkillGap() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialJobId = searchParams.get('jobId') || ''
  const initialRole = searchParams.get('role') || (initialJobId ? '' : 'Frontend Developer')

  const [mode, setMode] = useState(initialJobId ? 'job' : 'role')
  const [selectedJobId, setSelectedJobId] = useState(initialJobId)
  const [selectedRole, setSelectedRole] = useState(initialRole || 'Frontend Developer')
  const [savedJobs, setSavedJobs] = useState([])
  const [supportedRoles, setSupportedRoles] = useState(DEFAULT_ROLES)

  const [roadmap, setRoadmap] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [expandedSlugs, setExpandedSlugs] = useState({})
  const [updatingSlug, setUpdatingSlug] = useState('')

  // Load saved jobs for job-level target selection
  useEffect(() => {
    let active = true
    profileService
      .getSavedJobs()
      .then((res) => {
        if (!active) return
        const list = Array.isArray(res) ? res : res?.jobs || []
        setSavedJobs(list)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const fetchAnalysis = useCallback(async ({ targetMode, jobId, role }) => {
    if (targetMode === 'job' && !jobId) {
      setRoadmap(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await studentService.getSkillGapAnalysis(
        targetMode === 'job' ? { jobId } : { role }
      )
      setRoadmap(data?.roadmap || null)
      if (Array.isArray(data?.supportedRoles) && data.supportedRoles.length > 0) {
        setSupportedRoles(data.supportedRoles)
      }
    } catch (err) {
      setRoadmap(null)
      setError(err?.response?.data?.message || err?.message || 'Unable to generate skill gap analysis.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (mode === 'job' && !selectedJobId) {
        setRoadmap(null)
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')
      try {
        const data = await studentService.getSkillGapAnalysis(
          mode === 'job' ? { jobId: selectedJobId } : { role: selectedRole }
        )
        if (cancelled) return
        setRoadmap(data?.roadmap || null)
        if (Array.isArray(data?.supportedRoles) && data.supportedRoles.length > 0) {
          setSupportedRoles(data.supportedRoles)
        }
      } catch (err) {
        if (!cancelled) {
          setRoadmap(null)
          setError(
            err?.response?.data?.message || err?.message || 'Unable to generate skill gap analysis.'
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [mode, selectedJobId, selectedRole])

  const flashSuccess = (msg) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(''), 4500)
  }

  const handleSelectRole = (nextRole) => {
    setMode('role')
    setSelectedRole(nextRole)
    setSelectedJobId('')
    setSearchParams({ role: nextRole })
  }

  const handleSelectSavedJob = (nextJobId) => {
    setMode('job')
    setSelectedJobId(nextJobId)
    if (nextJobId) {
      setSearchParams({ jobId: nextJobId })
    }
  }

  const toggleExpand = (slug) => {
    setExpandedSlugs((prev) => ({ ...prev, [slug]: !prev[slug] }))
  }

  const handleUpdateSkill = async (skill, { status, syncToProfile = false }) => {
    if (!roadmap?.id || updatingSlug) return
    setUpdatingSlug(skill.skillSlug)
    setError('')
    try {
      const res = await studentService.updateRoadmapSkillProgress(roadmap.id, skill.skillSlug, {
        status,
        syncToProfile,
      })
      if (res?.roadmap) {
        setRoadmap(res.roadmap)
      }
      if (res?.profileSynced) {
        flashSuccess(
          `Added "${skill.canonicalName}" to your verified profile. Your job match scores and recommendations will reflect this update.`
        )
        // Refresh analysis to reflect updated verified skills
        await fetchAnalysis({
          targetMode: mode,
          jobId: selectedJobId,
          role: selectedRole,
        })
      } else {
        flashSuccess(`Updated "${skill.canonicalName}" status to ${status.replace('_', ' ')}.`)
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to update learning progress.')
    } finally {
      setUpdatingSlug('')
    }
  }

  const missingSkills = roadmap?.missingSkills || []
  const priorityCounts = {
    High: missingSkills.filter((s) => s.priority === 'High').length,
    Medium: missingSkills.filter((s) => s.priority === 'Medium').length,
    Low: missingSkills.filter((s) => s.priority === 'Low').length,
  }
  const completedCount = missingSkills.filter((s) => s.status === 'completed').length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skill Gap & Learning Roadmap"
        subtitle="Compare your verified skills against a target role or specific job, ordered by prerequisites and real market demand."
      />

      {/* Target Selection Card */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('role')
              setSearchParams({ role: selectedRole })
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              mode === 'role'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Target Career Role
          </button>
          <button
            type="button"
            onClick={() => setMode('job')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              mode === 'job'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Specific Saved Job
          </button>
        </div>

        {mode === 'role' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label
              htmlFor="target-role-select"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0"
            >
              Target Role / Domain:
            </label>
            <select
              id="target-role-select"
              aria-label="Target Role"
              value={selectedRole}
              onChange={(e) => handleSelectRole(e.target.value)}
              className="flex-1 max-w-md px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
            >
              {supportedRoles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label
              htmlFor="target-job-select"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0"
            >
              Select Saved Job:
            </label>
            <select
              id="target-job-select"
              aria-label="Target Job"
              value={selectedJobId}
              onChange={(e) => handleSelectSavedJob(e.target.value)}
              className="flex-1 max-w-md px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
            >
              <option value="">Choose a saved opportunity...</option>
              {selectedJobId && !savedJobs.some((j) => j.id === selectedJobId) && (
                <option value={selectedJobId}>
                  {roadmap?.targetJobTitle || `Selected Job (${selectedJobId})`}
                </option>
              )}
              {savedJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} — {j.company}
                </option>
              ))}
            </select>
          </div>
        )}
      </Card>

      {successMsg && (
        <div
          role="status"
          className="flex items-center gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <Card role="alert" className="p-5 border-red-200 dark:border-red-900/60">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Could not load skill gap roadmap</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              leftIcon={RefreshCw}
              onClick={() =>
                fetchAnalysis({
                  targetMode: mode,
                  jobId: selectedJobId,
                  role: selectedRole,
                })
              }
            >
              Retry
            </Button>
          </div>
        </Card>
      )}

      {loading ? (
        <Card aria-label="Loading skill gap analysis" className="p-6 space-y-4">
          <Skeleton className="h-6 w-56" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </Card>
      ) : !roadmap ? (
        <EmptyState
          title="Select a target role or saved job"
          description="Pick a career track or saved opportunity above to generate a personalized, prerequisite-ordered learning roadmap."
        />
      ) : (
        <>
          {/* Skill Gap Overview */}
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-500" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {roadmap.mode === 'job'
                      ? roadmap.targetJobTitle || 'Target Job Analysis'
                      : `${roadmap.targetRole} Track`}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Based on {roadmap.jobsAnalyzedCount} active job
                  {roadmap.jobsAnalyzedCount === 1 ? '' : 's'} · Compared against your verified profile skills
                </p>
              </div>
              <div className="text-left sm:text-right">
                <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
                  {roadmap.coveragePercent}%
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Skill Coverage
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-400 text-[11px] block">Total Est. Study</span>
                <span className="text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-1 mt-0.5">
                  <Clock className="w-3.5 h-3.5 text-indigo-500" />
                  {roadmap.totalEstimatedHours}h
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-400 text-[11px] block">Priority Breakdown</span>
                <span className="text-xs font-bold text-slate-900 dark:text-white block mt-1">
                  {priorityCounts.High} High · {priorityCounts.Medium} Med · {priorityCounts.Low} Low
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-400 text-[11px] block">Mandatory Skills</span>
                <span className="text-xs font-bold text-slate-900 dark:text-white block mt-1">
                  {roadmap.matchedMandatorySkills?.length || 0} matched ·{' '}
                  {roadmap.missingMandatorySkills?.length || 0} missing
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-400 text-[11px] block">Roadmap Progress</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 block mt-1">
                  {completedCount} of {missingSkills.length} completed
                </span>
              </div>
            </div>

            {/* Matched Skills Summary */}
            {((roadmap.matchedMandatorySkills?.length || 0) > 0 ||
              (roadmap.matchedPreferredSkills?.length || 0) > 0) && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Verified Skills You Already Have
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[...(roadmap.matchedMandatorySkills || []), ...(roadmap.matchedPreferredSkills || [])].map(
                    (sk) => (
                      <span
                        key={sk}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {sk}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* Prerequisite-Ordered Learning Roadmap */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Prerequisite-Ordered Learning Path ({missingSkills.length} skills)
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">
                Foundational prerequisites appear first
              </span>
            </div>

            {missingSkills.length === 0 ? (
              <Card className="p-6 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {roadmap.jobsAnalyzedCount === 0
                    ? 'No active jobs matched this role yet'
                    : 'All required skills covered!'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {roadmap.jobsAnalyzedCount === 0
                    ? 'Try selecting another career track or a specific saved job.'
                    : 'Your verified profile already covers every required skill for this target.'}
                </p>
              </Card>
            ) : (
              missingSkills.map((skill, idx) => {
                const isExpanded = Boolean(expandedSlugs[skill.skillSlug])
                const isBusy = updatingSlug === skill.skillSlug
                return (
                  <Card
                    key={skill.skillSlug}
                    className="p-4 sm:p-5 space-y-3 border-slate-200/80 dark:border-[#282D4A]"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold shrink-0">
                            {idx + 1}
                          </span>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                            {skill.canonicalName}
                          </h4>
                          <Badge
                            variant={
                              skill.priority === 'High'
                                ? 'danger'
                                : skill.priority === 'Medium'
                                ? 'warning'
                                : 'secondary'
                            }
                          >
                            {skill.priority} Priority
                          </Badge>
                          <Badge variant={skill.isMandatory ? 'primary' : 'outline'}>
                            {skill.isPrerequisite
                              ? 'Prerequisite'
                              : skill.isMandatory
                              ? 'Mandatory'
                              : 'Preferred'}
                          </Badge>
                          <Badge
                            variant={
                              skill.status === 'completed'
                                ? 'success'
                                : skill.status === 'in_progress'
                                ? 'primary'
                                : 'secondary'
                            }
                          >
                            {skill.status.replace('_', ' ')}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Layers className="w-3 h-3" />
                            {skill.category}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            ~{skill.estHours}h estimated
                          </span>
                          {typeof skill.demandFrequency === 'number' && (
                            <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold">
                              <Compass className="w-3 h-3" />
                              Required in {skill.demandFrequency}% of role jobs ({skill.jobsRequiringCount})
                            </span>
                          )}
                          {skill.prerequisites?.length > 0 && (
                            <span>Prerequisites: {skill.prerequisites.join(', ')}</span>
                          )}
                        </div>
                      </div>

                      {/* Progress Action Controls */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {skill.status === 'pending' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            leftIcon={Play}
                            onClick={() => handleUpdateSkill(skill, { status: 'in_progress' })}
                          >
                            Start Learning
                          </Button>
                        )}
                        {skill.status !== 'completed' && (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            leftIcon={CheckCircle2}
                            onClick={() => handleUpdateSkill(skill, { status: 'completed' })}
                          >
                            Mark Completed
                          </Button>
                        )}
                        {skill.status === 'completed' && !skill.syncedToProfile && (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            leftIcon={UserPlus}
                            onClick={() =>
                              handleUpdateSkill(skill, { status: 'completed', syncToProfile: true })
                            }
                          >
                            Add to Profile
                          </Button>
                        )}
                        {skill.syncedToProfile && (
                          <Badge variant="success">Synced to Profile</Badge>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleExpand(skill.skillSlug)}
                          aria-expanded={isExpanded}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Milestones ({skill.milestones?.length || 0})</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {skill.status === 'completed' && !skill.syncedToProfile && (
                      <p className="text-[11px] text-indigo-600 dark:text-indigo-400">
                        Ready to showcase {skill.canonicalName}? Click &ldquo;Add to Profile&rdquo; to add it to your verified skills and update your job match scores.
                      </p>
                    )}

                    {/* Expandable Ordered Milestones */}
                    {isExpanded && Array.isArray(skill.milestones) && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        {skill.milestones.map((m) => (
                          <div
                            key={`${skill.skillSlug}-m-${m.order}`}
                            className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {m.order}. {m.title}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {m.description}
                              </p>
                            </div>
                            <span className="text-[11px] font-medium text-slate-400 shrink-0">
                              ~{m.estimatedHours}h
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                )
              })
            )}
          </div>
        </>
      )}
    </div>
  )
}
