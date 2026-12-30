import { CheckCircle2, AlertCircle, Sparkles, TrendingUp } from 'lucide-react'
import { Card, Badge, Skeleton } from '../ui'

const PRIORITY_BADGE = {
  high: { label: 'High impact', variant: 'warning' },
  medium: { label: 'Medium', variant: 'operational' },
  low: { label: 'Optional', variant: 'neutral' },
}

const SECTION_LABELS = {
  basicInfo: 'Basic Info',
  summary: 'Summary',
  skills: 'Skills',
  education: 'Education',
  experience: 'Experience',
  projects: 'Projects',
  certifications: 'Certifications',
  resume: 'Resume',
}

export function ProfileCompletenessCard({
  completeness = null,
  profileStrength = 0,
  loading = false,
  error = null,
}) {
  if (loading) {
    return (
      <Card className="space-y-3 border-slate-200/80 dark:border-[#282D4A]">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-2.5 w-full rounded-full" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </Card>
    )
  }

  if (error) {
    return (
      <Card className="space-y-2 border-red-200 dark:border-red-900/60" role="alert">
        <div className="flex items-center gap-2 text-xs font-semibold text-red-600 dark:text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Unable to calculate profile completeness</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{error}</p>
      </Card>
    )
  }

  const score = Math.min(100, Math.max(0, Number(completeness?.overallScore ?? profileStrength ?? 0)))
  const sectionScores = completeness?.sectionScores || {}
  const suggestions = Array.isArray(completeness?.suggestions) ? completeness.suggestions : []

  return (
    <Card
      className="space-y-4 border-slate-200/80 dark:border-[#282D4A]"
      aria-label="Profile completeness summary"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Profile Strength</h3>
        </div>
        <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
          {score}/100
        </span>
      </div>

      {/* Progress Bar */}
      <div
        className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
        role="progressbar"
        aria-valuenow={score}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Profile strength percentage"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 transition-all duration-300"
          style={{ width: `${score}%` }}
        />
      </div>

      {/* Section Breakdown Pills */}
      {Object.keys(sectionScores).length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(sectionScores).map(([key, item]) => {
            const done = item.score >= item.max
            return (
              <div
                key={key}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800 text-[11px]"
              >
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 truncate">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      done ? 'text-emerald-500' : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                  <span className="truncate">{SECTION_LABELS[key] || key}</span>
                </span>
                <span className="font-semibold text-slate-500 dark:text-slate-400 ml-1">
                  {item.score}/{item.max}
                </span>
              </div>
            )
          })}
        </div>
      )}

      {/* Actionable Suggestions */}
      {suggestions.length === 0 ? (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Your profile is complete and recruiter-ready!</span>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Recommended Improvements
          </p>
          <ul className="space-y-2">
            {suggestions.slice(0, 4).map((sug, idx) => {
              const prio = PRIORITY_BADGE[sug.priority] || PRIORITY_BADGE.medium
              return (
                <li
                  key={`${sug.section}-${idx}`}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={prio.variant}>{prio.label}</Badge>
                    {sug.potentialScoreGain > 0 && (
                      <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                        +{sug.potentialScoreGain} pts
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {sug.message}
                  </p>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Card>
  )
}
