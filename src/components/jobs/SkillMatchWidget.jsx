import { useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import {
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Clock,
  TrendingUp,
  Sparkles,
  Info,
  ChevronDown,
  ChevronUp,
  MapPin,
  Briefcase,
  Layers,
  Cpu,
  GitBranch,
} from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'
import { Skeleton } from '../ui'
import { cn } from '../../utils/cn'

function SubScoreBar({ label, weightLabel, score, unavailableText, icon: Icon, description }) {
  const isAvailable = typeof score === 'number' && Number.isFinite(score)
  const barColor = !isAvailable
    ? 'bg-slate-300 dark:bg-slate-700'
    : score >= 75
    ? 'bg-emerald-500'
    : score >= 50
    ? 'bg-indigo-600'
    : 'bg-amber-500'

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {Icon && <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{label}</span>
          {weightLabel && (
            <span className="text-[10px] text-slate-400 shrink-0">({weightLabel})</span>
          )}
        </div>
        <span
          className={cn(
            'font-bold text-xs shrink-0',
            !isAvailable
              ? 'text-slate-400 italic font-medium'
              : score >= 75
              ? 'text-emerald-600 dark:text-emerald-400'
              : score >= 50
              ? 'text-indigo-600 dark:text-indigo-400'
              : 'text-amber-600 dark:text-amber-400'
          )}
        >
          {isAvailable ? `${score}%` : unavailableText || 'Unavailable'}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={isAvailable ? score : undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"
      >
        <div
          className={cn('h-full rounded-full transition-all duration-500', barColor)}
          style={{ width: isAvailable ? `${Math.max(4, score)}%` : '0%' }}
        />
      </div>
      {description && (
        <p className="text-[11px] text-slate-400 leading-snug">{description}</p>
      )}
    </div>
  )
}

export function SkillMatchWidget({
  skillMatch,
  jobId = null,
  loading = false,
  error = '',
  missingProfile = false,
  className,
}) {
  const [showBreakdown, setShowBreakdown] = useState(false)
  const inRouter = useInRouterContext()

  if (loading) {
    return (
      <Card
        aria-label="Loading compatibility analysis"
        className={cn('p-5 sm:p-6 space-y-4 border-slate-200/90 dark:border-[#282D4A]', className)}
      >
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-3 w-full" />
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      </Card>
    )
  }

  if (error) {
    return (
      <Card
        role="alert"
        className={cn('p-5 sm:p-6 border-red-200/80 dark:border-red-900/60', className)}
      >
        <div className="flex items-start gap-2.5 text-xs text-red-600 dark:text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Unable to load compatibility analysis</p>
            <p className="text-[11px] mt-0.5 opacity-90">{error}</p>
          </div>
        </div>
      </Card>
    )
  }

  if (missingProfile) {
    return (
      <Card className={cn('p-5 sm:p-6 border-slate-200/90 dark:border-[#282D4A]', className)}>
        <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">Complete your profile for Semantic Hybrid Matching</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Add your skills, projects, education, and experience so SkillBridge can calculate your personalized compatibility score.
            </p>
          </div>
        </div>
      </Card>
    )
  }

  if (!skillMatch) return null

  const overallScore =
    typeof skillMatch.overallScore === 'number'
      ? skillMatch.overallScore
      : skillMatch.matchScore || 0
  const matchingMode = skillMatch.matchingMode || (skillMatch.semanticAvailable ? 'hybrid' : 'fallback')
  const semanticAvailable = Boolean(skillMatch.semanticAvailable)
  const breakdown = skillMatch.breakdown || {
    semantic: null,
    skills: overallScore,
    experienceEducation: null,
    locationMode: null,
  }

  const {
    matchLevel = 'Moderate Match',
    matchingSkills = [],
    relatedMatches = [],
    missingSkills = [],
    strengths = [],
    considerations = [],
    suggestedImprovements = [],
    fallbackReason = '',
    calculationDetails = {},
    disclaimer = '',
  } = skillMatch

  const getScoreColor = (score) => {
    if (score >= 75) return 'text-emerald-600 dark:text-emerald-400'
    if (score >= 50) return 'text-indigo-600 dark:text-indigo-400'
    return 'text-amber-600 dark:text-amber-400'
  }

  const getProgressBarColor = (score) => {
    if (score >= 75) return 'bg-emerald-500'
    if (score >= 50) return 'bg-indigo-600'
    return 'bg-amber-500'
  }

  const isHybrid = matchingMode === 'hybrid' && semanticAvailable

  return (
    <Card className={cn('p-5 sm:p-6 space-y-5 border-slate-200/90 dark:border-[#282D4A]', className)}>
      {/* Header & Overall Score */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Semantic Hybrid Match
            </h3>
            {isHybrid ? (
              <Badge variant="primary" className="text-[10px] py-0 px-2 font-semibold inline-flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" />
                <span>Hybrid Vector + Taxonomy</span>
              </Badge>
            ) : (
              <Badge variant="warning" className="text-[10px] py-0 px-2 font-semibold">
                Skill-based fallback matching
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isHybrid
              ? 'Combines semantic vector similarity, Skill Taxonomy proximity, experience/education, and location fit.'
              : 'Semantic embeddings are currently unavailable; score uses renormalized taxonomy skills, experience/education, and location fit.'}
          </p>
        </div>

        {/* Score Dial */}
        <div className="text-right shrink-0">
          <div className={cn('text-2xl sm:text-3xl font-extrabold tracking-tight', getScoreColor(overallScore))}>
            {overallScore}%
          </div>
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            {matchLevel}
          </span>
        </div>
      </div>

      {/* Overall Progress Bar */}
      <div className="space-y-1.5">
        <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className={cn('h-full rounded-full transition-all duration-500', getProgressBarColor(overallScore))}
            style={{ width: `${Math.max(5, overallScore)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>
            {matchingSkills.length} exact skill match{matchingSkills.length === 1 ? '' : 'es'}
            {relatedMatches.length > 0 ? ` · ${relatedMatches.length} related` : ''}
          </span>
          <button
            type="button"
            onClick={() => setShowBreakdown((prev) => !prev)}
            aria-expanded={showBreakdown}
            className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer font-medium"
          >
            <HelpCircle className="w-3 h-3" />
            <span>{showBreakdown ? 'Hide breakdown' : 'Transparent breakdown'}</span>
            {showBreakdown ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* 4-Factor Sub-Score Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
        <SubScoreBar
          label="Semantic Fit"
          weightLabel={isHybrid ? '40%' : 'Fallback'}
          score={breakdown.semantic}
          unavailableText="Unavailable (fallback)"
          icon={Cpu}
        />
        <SubScoreBar
          label="Taxonomy Skills"
          weightLabel={isHybrid ? '35%' : '58%'}
          score={breakdown.skills}
          icon={Layers}
        />
        <SubScoreBar
          label="Experience & Education"
          weightLabel={isHybrid ? '15%' : '25%'}
          score={breakdown.experienceEducation}
          icon={Briefcase}
        />
        <SubScoreBar
          label="Location & Work Mode"
          weightLabel={isHybrid ? '10%' : '17%'}
          score={breakdown.locationMode}
          icon={MapPin}
        />
      </div>

      {/* Expandable Transparent Breakdown */}
      {showBreakdown && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs space-y-2">
          <div className="font-semibold text-slate-900 dark:text-white">
            How Your Score Was Calculated
          </div>
          <p className="text-slate-600 dark:text-slate-400 font-mono text-[11px] bg-white dark:bg-slate-800 p-2 rounded border border-slate-200 dark:border-slate-700">
            {calculationDetails.formula ||
              (isHybrid
                ? 'Overall = (Semantic × 0.40) + (Taxonomy Skills × 0.35) + (Experience/Education × 0.15) + (Location/Mode × 0.10)'
                : 'Fallback = (Taxonomy Skills × 58.3%) + (Experience/Education × 25.0%) + (Location/Mode × 16.7%)')}
          </p>
          {!isHybrid && fallbackReason && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              Fallback reason: {fallbackReason}
            </p>
          )}
          {relatedMatches.length > 0 && (
            <div className="pt-1 space-y-1">
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Taxonomy Proximity Credit (Non-Exact):
              </p>
              {relatedMatches.map((rm) => (
                <p key={`${rm.requiredSkill}-${rm.profileSkill}`} className="text-[11px] text-slate-500 dark:text-slate-400">
                  • {rm.explanation} ({Math.round(rm.score * 100)}% credit)
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Strengths & Considerations */}
      {(strengths.length > 0 || considerations.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          {strengths.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Key Strengths
              </div>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {strengths.slice(0, 4).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {considerations.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                Considerations
              </div>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {considerations.slice(0, 4).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Matching Skills */}
      <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          <span>Matching Skills ({matchingSkills.length})</span>
        </div>
        {matchingSkills.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {matchingSkills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60"
              >
                <CheckCircle2 className="w-3 h-3" />
                {skill}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic">
            No exact required skill matches yet.
          </p>
        )}
      </div>

      {/* Missing Skills */}
      {missingSkills.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
            <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
            <span>Missing Skills for this Role ({missingSkills.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {missingSkills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/50"
              >
                • {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Suggested Improvements */}
      {suggestedImprovements.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
            <TrendingUp className="w-3.5 h-3.5 text-indigo-500" />
            <span>Suggested Skills to Improve Readiness</span>
          </div>
          <div className="space-y-2">
            {suggestedImprovements.map((sug) => (
              <div
                key={sug.skill}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {sug.skill}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium">
                    <Clock className="w-3 h-3 text-indigo-400" />
                    ~{sug.estHours}h practice
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {sug.tip}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Generate Learning Roadmap CTA (Student Job Context) */}
      {jobId && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          {inRouter ? (
            <Link
              to={`/student/skill-gap?jobId=${encodeURIComponent(jobId)}`}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors shadow-xs"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Generate Learning Roadmap</span>
            </Link>
          ) : (
            <a
              href={`/student/skill-gap?jobId=${encodeURIComponent(jobId)}`}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors shadow-xs"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Generate Learning Roadmap</span>
            </a>
          )}
        </div>
      )}

      {/* Transparent Disclaimer */}
      <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        <strong className="text-slate-700 dark:text-slate-300 block mb-0.5">
          Match Methodology Disclaimer:
        </strong>
        {disclaimer ||
          'This compatibility analysis is provided for informational and career-readiness guidance only. It never makes automated hiring or rejection decisions.'}
      </div>
    </Card>
  )
}
