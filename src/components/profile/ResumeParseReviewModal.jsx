import { useState } from 'react'
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  GraduationCap,
  Briefcase,
  FolderGit2,
  Award,
  Code2,
  X,
} from 'lucide-react'
import { Button, Badge } from '../ui'

const SECTIONS = [
  { key: 'skills', label: 'Skills', icon: Code2 },
  { key: 'education', label: 'Education', icon: GraduationCap },
  { key: 'experience', label: 'Experience', icon: Briefcase },
  { key: 'projects', label: 'Projects', icon: FolderGit2 },
  { key: 'certifications', label: 'Certifications', icon: Award },
]

function getConfidenceMeta(score) {
  const num = Number(score ?? 0)
  if (num >= 0.8) return { label: 'High confidence', variant: 'success' }
  if (num >= 0.5) return { label: 'Medium confidence', variant: 'warning' }
  return { label: 'Low confidence', variant: 'neutral' }
}

function buildInitialDraft(extractedData) {
  const ed = extractedData || {}
  return {
    skills: Array.isArray(ed.skills) ? [...ed.skills] : [],
    education: Array.isArray(ed.education) ? ed.education.map((x) => ({ ...x })) : [],
    experience: Array.isArray(ed.experience) ? ed.experience.map((x) => ({ ...x })) : [],
    projects: Array.isArray(ed.projects) ? ed.projects.map((x) => ({ ...x })) : [],
    certifications: Array.isArray(ed.certifications) ? ed.certifications.map((x) => ({ ...x })) : [],
  }
}

export function ResumeParseReviewModal({
  isOpen,
  parseResult,
  onClose,
  onApply,
  applying = false,
  error = null,
}) {
  const [activeTab, setActiveTab] = useState('skills')
  const [draft, setDraft] = useState(() => buildInitialDraft(parseResult?.extractedData))
  const [selectedSections, setSelectedSections] = useState(() => {
    const initial = buildInitialDraft(parseResult?.extractedData)
    return {
      skills: initial.skills.length > 0,
      education: initial.education.length > 0,
      experience: initial.experience.length > 0,
      projects: initial.projects.length > 0,
      certifications: initial.certifications.length > 0,
    }
  })
  const [selectedItems, setSelectedItems] = useState(() => {
    const initial = buildInitialDraft(parseResult?.extractedData)
    const initFlags = (arr) => Object.fromEntries(arr.map((_, i) => [i, true]))
    return {
      education: initFlags(initial.education),
      experience: initFlags(initial.experience),
      projects: initFlags(initial.projects),
      certifications: initFlags(initial.certifications),
    }
  })

  if (!isOpen || !parseResult) return null

  const confidenceScores = parseResult.confidenceScores || {}
  const warnings = Array.isArray(parseResult.warnings) ? parseResult.warnings : []

  const toggleSection = (key) => {
    setSelectedSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleSelectAll = () => {
    setSelectedSections({
      skills: draft.skills.length > 0,
      education: draft.education.length > 0,
      experience: draft.experience.length > 0,
      projects: draft.projects.length > 0,
      certifications: draft.certifications.length > 0,
    })
    const allTrue = (arr) => Object.fromEntries(arr.map((_, i) => [i, true]))
    setSelectedItems({
      education: allTrue(draft.education),
      experience: allTrue(draft.experience),
      projects: allTrue(draft.projects),
      certifications: allTrue(draft.certifications),
    })
  }

  const handleDeselectAll = () => {
    setSelectedSections({
      skills: false,
      education: false,
      experience: false,
      projects: false,
      certifications: false,
    })
    setSelectedItems({
      education: {},
      experience: {},
      projects: {},
      certifications: {},
    })
  }

  const updateArrayItem = (sectionKey, index, field, value) => {
    setDraft((prev) => ({
      ...prev,
      [sectionKey]: prev[sectionKey].map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      ),
    }))
  }

  const removeArrayItem = (sectionKey, index) => {
    setDraft((prev) => ({
      ...prev,
      [sectionKey]: prev[sectionKey].filter((_, i) => i !== index),
    }))
  }

  const toggleItemSelection = (sectionKey, index) => {
    setSelectedItems((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        [index]: !prev[sectionKey]?.[index],
      },
    }))
  }

  const activeSelectedKeys = SECTIONS.map((s) => s.key).filter((k) => selectedSections[k])

  const handleConfirmApply = () => {
    if (applying || activeSelectedKeys.length === 0) return

    const approvedData = {}
    if (selectedSections.skills) {
      approvedData.skills = draft.skills.map((s) => s.trim()).filter(Boolean)
    }
    for (const key of ['education', 'experience', 'projects', 'certifications']) {
      if (selectedSections[key]) {
        approvedData[key] = draft[key].filter((_, idx) => selectedItems[key]?.[idx] !== false)
      }
    }

    onApply({
      selectedSections: activeSelectedKeys,
      data: approvedData,
    })
  }

  const activeConfidence = getConfidenceMeta(confidenceScores[activeTab])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-parse-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-[#161928] border border-slate-200 dark:border-[#282D4A] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="resume-parse-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
              >
                Review Extracted Resume Information
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Review the information extracted from your resume before adding it to your profile.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            aria-label="Close review modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warnings / Errors */}
        {(warnings.length > 0 || error) && (
          <div className="px-5 pt-3 space-y-2">
            {warnings.map((warn, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{warn}</span>
              </div>
            ))}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>
        )}

        {/* Section Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {SECTIONS.map(({ key, label, icon: Icon }) => {
            const count = draft[key]?.length || 0
            const isActive = activeTab === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* Section Approval Bar & Confidence Badge */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(selectedSections[activeTab])}
                onChange={() => toggleSection(activeTab)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Import {SECTIONS.find((s) => s.key === activeTab)?.label} section</span>
            </label>
            <div className="flex items-center gap-2">
              <Badge variant={activeConfidence.variant}>{activeConfidence.label}</Badge>
              <span className="text-[11px] text-slate-400">
                AI-extracted — please verify before importing
              </span>
            </div>
          </div>

          {/* Skills Tab */}
          {activeTab === 'skills' && (
            <div className="space-y-3">
              {draft.skills.length === 0 ? (
                <p className="text-xs text-slate-500">No skills were extracted from this resume.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {draft.skills.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold border border-indigo-200/70 dark:border-indigo-800"
                    >
                      <span>{skill}</span>
                      <button
                        type="button"
                        aria-label={`Remove skill ${skill}`}
                        onClick={() => removeArrayItem('skills', idx)}
                        className="text-indigo-400 hover:text-red-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Education Tab */}
          {activeTab === 'education' && (
            <div className="space-y-3">
              {draft.education.length === 0 ? (
                <p className="text-xs text-slate-500">No education records were extracted.</p>
              ) : (
                draft.education.map((edu, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedItems.education?.[idx] !== false}
                          onChange={() => toggleItemSelection('education', idx)}
                        />
                        <span>Include entry #{idx + 1}</span>
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove education ${idx + 1}`}
                        onClick={() => removeArrayItem('education', idx)}
                        className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        aria-label={`Education ${idx + 1} institution`}
                        value={edu.institution || ''}
                        onChange={(e) => updateArrayItem('education', idx, 'institution', e.target.value)}
                        placeholder="Institution"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        aria-label={`Education ${idx + 1} degree`}
                        value={edu.degree || ''}
                        onChange={(e) => updateArrayItem('education', idx, 'degree', e.target.value)}
                        placeholder="Degree"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        aria-label={`Education ${idx + 1} field of study`}
                        value={edu.fieldOfStudy || ''}
                        onChange={(e) => updateArrayItem('education', idx, 'fieldOfStudy', e.target.value)}
                        placeholder="Field of study"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        aria-label={`Education ${idx + 1} grade`}
                        value={edu.grade || ''}
                        onChange={(e) => updateArrayItem('education', idx, 'grade', e.target.value)}
                        placeholder="GPA / Grade"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Experience Tab */}
          {activeTab === 'experience' && (
            <div className="space-y-3">
              {draft.experience.length === 0 ? (
                <p className="text-xs text-slate-500">No work experience records were extracted.</p>
              ) : (
                draft.experience.map((exp, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedItems.experience?.[idx] !== false}
                          onChange={() => toggleItemSelection('experience', idx)}
                        />
                        <span>Include experience #{idx + 1}</span>
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove experience ${idx + 1}`}
                        onClick={() => removeArrayItem('experience', idx)}
                        className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        aria-label={`Experience ${idx + 1} title`}
                        value={exp.title || ''}
                        onChange={(e) => updateArrayItem('experience', idx, 'title', e.target.value)}
                        placeholder="Role / Title"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        aria-label={`Experience ${idx + 1} company`}
                        value={exp.company || ''}
                        onChange={(e) => updateArrayItem('experience', idx, 'company', e.target.value)}
                        placeholder="Company"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                    <textarea
                      rows={2}
                      aria-label={`Experience ${idx + 1} description`}
                      value={exp.description || ''}
                      onChange={(e) => updateArrayItem('experience', idx, 'description', e.target.value)}
                      placeholder="Responsibilities and impact"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {/* Projects Tab */}
          {activeTab === 'projects' && (
            <div className="space-y-3">
              {draft.projects.length === 0 ? (
                <p className="text-xs text-slate-500">No projects were extracted.</p>
              ) : (
                draft.projects.map((proj, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedItems.projects?.[idx] !== false}
                          onChange={() => toggleItemSelection('projects', idx)}
                        />
                        <span>Include project #{idx + 1}</span>
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove project ${idx + 1}`}
                        onClick={() => removeArrayItem('projects', idx)}
                        className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <input
                      type="text"
                      aria-label={`Project ${idx + 1} title`}
                      value={proj.title || ''}
                      onChange={(e) => updateArrayItem('projects', idx, 'title', e.target.value)}
                      placeholder="Project name"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <textarea
                      rows={2}
                      aria-label={`Project ${idx + 1} description`}
                      value={proj.description || ''}
                      onChange={(e) => updateArrayItem('projects', idx, 'description', e.target.value)}
                      placeholder="Project description"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {/* Certifications Tab */}
          {activeTab === 'certifications' && (
            <div className="space-y-3">
              {draft.certifications.length === 0 ? (
                <p className="text-xs text-slate-500">No certifications were extracted.</p>
              ) : (
                draft.certifications.map((cert, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedItems.certifications?.[idx] !== false}
                          onChange={() => toggleItemSelection('certifications', idx)}
                        />
                        <span>Include certification #{idx + 1}</span>
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove certification ${idx + 1}`}
                        onClick={() => removeArrayItem('certifications', idx)}
                        className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        aria-label={`Certification ${idx + 1} name`}
                        value={cert.name || ''}
                        onChange={(e) => updateArrayItem('certifications', idx, 'name', e.target.value)}
                        placeholder="Certification name"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        aria-label={`Certification ${idx + 1} issuer`}
                        value={cert.issuer || ''}
                        onChange={(e) => updateArrayItem('certifications', idx, 'issuer', e.target.value)}
                        placeholder="Issuing organization"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={handleSelectAll} disabled={applying}>
              Select All
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={handleDeselectAll} disabled={applying}>
              Deselect All
            </Button>
          </div>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={applying}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              leftIcon={CheckCircle2}
              disabled={applying || activeSelectedKeys.length === 0}
              onClick={handleConfirmApply}
            >
              {applying ? 'Applying...' : 'Apply Selected Information'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
