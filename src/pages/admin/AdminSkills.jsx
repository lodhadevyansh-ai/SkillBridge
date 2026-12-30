import { useState, useEffect, useCallback } from 'react'
import {
  Search,
  Plus,
  Edit3,
  GitMerge,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Layers,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react'
import { Button, Card, Badge, Skeleton } from '../../components/ui'
import { skillService } from '../../services/skillService'
import { useDebounce } from '../../hooks/useDebounce'

const DEFAULT_CATEGORIES = [
  'Frontend Development',
  'Backend Development',
  'Full Stack Development',
  'Programming Languages',
  'Databases',
  'Cloud Computing',
  'DevOps',
  'Data Science',
  'Artificial Intelligence',
  'Machine Learning',
  'Cybersecurity',
  'Mobile Development',
  'UI/UX Design',
  'Product Management',
  'Business and Analytics',
  'Testing and QA',
  'Soft Skills',
  'Other',
]

const EMPTY_FORM = {
  canonicalName: '',
  slug: '',
  category: 'Frontend Development',
  aliasesText: '',
  parentSkillSlug: '',
  relatedSlugsText: '',
  demandScore: 65,
  estHours: 12,
  learningTips: '',
  isActive: true,
}

export function AdminSkills() {
  const [skills, setSkills] = useState([])
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES)
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 250)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [page, setPage] = useState(1)

  // Create / Edit modal state
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingSkill, setEditingSkill] = useState(null)
  const [formState, setFormState] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Merge modal state
  const [isMergeOpen, setIsMergeOpen] = useState(false)
  const [mergeSource, setMergeSource] = useState(null)
  const [mergeTargetId, setMergeTargetId] = useState('')
  const [mergeConfirmed, setMergeConfirmed] = useState(false)
  const [mergeError, setMergeError] = useState('')
  const [merging, setMerging] = useState(false)

  const [reloadTick, setReloadTick] = useState(0)

  const refreshList = useCallback(() => {
    setReloadTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    const fetchSkills = async () => {
      setLoading(true)
      setError('')
      try {
        const res = await skillService.getAdminSkills({
          q: debouncedSearch,
          category: categoryFilter,
          status: statusFilter,
          page,
          limit: 15,
        })
        if (cancelled) return
        setSkills(res.skills || [])
        if (Array.isArray(res.categories) && res.categories.length > 0) {
          setCategories(res.categories)
        }
        setPagination(res.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 })
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Failed to load skill taxonomy.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    fetchSkills()
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, categoryFilter, statusFilter, page, reloadTick])

  const flashSuccess = (msg) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(''), 4000)
  }

  const openCreateModal = () => {
    setEditingSkill(null)
    setFormState(EMPTY_FORM)
    setFormError('')
    setIsFormOpen(true)
  }

  const openEditModal = (skill) => {
    setEditingSkill(skill)
    setFormState({
      canonicalName: skill.canonicalName || '',
      slug: skill.slug || '',
      category: skill.category || 'Other',
      aliasesText: (skill.aliases || []).join(', '),
      parentSkillSlug: skill.parentSkillSlug || '',
      relatedSlugsText: (skill.relatedSlugs || []).join(', '),
      demandScore: skill.demandScore ?? 50,
      estHours: skill.estHours ?? 10,
      learningTips: skill.learningTips || '',
      isActive: skill.isActive !== false,
    })
    setFormError('')
    setIsFormOpen(true)
  }

  const handleSaveSkill = async (e) => {
    e.preventDefault()
    setFormError('')

    if (!formState.canonicalName.trim()) {
      setFormError('Canonical name is required.')
      return
    }

    const aliases = formState.aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const relatedSlugs = formState.relatedSlugsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)

    const payload = {
      canonicalName: formState.canonicalName.trim(),
      category: formState.category,
      aliases,
      parentSkillSlug: formState.parentSkillSlug.trim().toLowerCase() || null,
      relatedSlugs,
      demandScore: Number(formState.demandScore) || 50,
      estHours: Number(formState.estHours) || 0,
      learningTips: formState.learningTips.trim(),
      isActive: Boolean(formState.isActive),
    }

    if (!editingSkill && formState.slug.trim()) {
      payload.slug = formState.slug.trim().toLowerCase()
    }

    try {
      setSubmitting(true)
      if (editingSkill) {
        await skillService.updateSkill(editingSkill.id, payload)
        flashSuccess(`Updated skill "${payload.canonicalName}".`)
      } else {
        await skillService.createSkill(payload)
        flashSuccess(`Created canonical skill "${payload.canonicalName}".`)
      }
      setIsFormOpen(false)
      await refreshList()
    } catch (err) {
      setFormError(err?.message || 'Failed to save skill.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleActive = async (skill) => {
    setError('')
    try {
      await skillService.updateSkill(skill.id, { isActive: !skill.isActive })
      flashSuccess(
        skill.isActive
          ? `Deactivated "${skill.canonicalName}" (historical references preserved).`
          : `Reactivated "${skill.canonicalName}".`
      )
      await refreshList()
    } catch (err) {
      setError(err?.message || 'Failed to update skill status.')
    }
  }

  const openMergeModal = (skill) => {
    setMergeSource(skill)
    setMergeTargetId('')
    setMergeConfirmed(false)
    setMergeError('')
    setIsMergeOpen(true)
  }

  const handleConfirmMerge = async (e) => {
    e.preventDefault()
    setMergeError('')
    if (!mergeSource || !mergeTargetId.trim()) {
      setMergeError('Please specify the target canonical skill slug or ID.')
      return
    }
    if (!mergeConfirmed) {
      setMergeError('Please confirm that aliases and historical references will be merged.')
      return
    }
    try {
      setMerging(true)
      await skillService.mergeSkills({
        sourceSkillId: mergeSource.id,
        targetSkillId: mergeTargetId.trim(),
      })
      setIsMergeOpen(false)
      flashSuccess(`Merged "${mergeSource.canonicalName}" into target canonical skill.`)
      await refreshList()
    } catch (err) {
      setMergeError(err?.message || 'Failed to merge skills.')
    } finally {
      setMerging(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold uppercase tracking-wider">
            <Layers className="w-4 h-4" />
            <span>Skill Taxonomy Governance</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            Skill Taxonomy Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Manage canonical skills, aliases, parent-child hierarchies, related technologies, and safe duplicate merges.
          </p>
        </div>

        <Button type="button" onClick={openCreateModal} leftIcon={Plus}>
          Add Canonical Skill
        </Button>
      </div>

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
        <div
          role="alert"
          className="flex items-center gap-2 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search taxonomy skills"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Search by canonical name, alias, or slug..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value)
              setPage(1)
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>
      </Card>

      {/* Skills Table */}
      <Card className="overflow-hidden p-0">
        {loading ? (
          <div className="p-6 space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : skills.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No skills match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 font-semibold">Canonical Skill</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Aliases</th>
                  <th className="py-3 px-4 font-semibold">Parent</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {skills.map((skill) => (
                  <tr
                    key={skill.id || skill.slug}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {skill.canonicalName}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">{skill.slug}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {skill.category}
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <div className="flex flex-wrap gap-1">
                        {(skill.aliases || []).length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          skill.aliases.slice(0, 4).map((alias) => (
                            <span
                              key={alias}
                              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px]"
                            >
                              {alias}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {skill.parentSkillSlug || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={skill.isActive ? 'success' : 'secondary'}>
                        {skill.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(skill)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {skill.isActive && (
                          <button
                            type="button"
                            onClick={() => openMergeModal(skill)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
                          >
                            <GitMerge className="w-3 h-3" />
                            <span>Merge</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleActive(skill)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            skill.isActive
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                          }`}
                        >
                          {skill.isActive ? (
                            <>
                              <XCircle className="w-3 h-3" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total skills)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              leftIcon={ChevronLeft}
            >
              Prev
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              rightIcon={ChevronRight}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>

      {/* Create / Edit Skill Modal */}
      {isFormOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingSkill ? 'Edit canonical skill' : 'Create canonical skill'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#161928] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editingSkill ? `Edit Skill: ${editingSkill.canonicalName}` : 'Create Canonical Skill'}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setIsFormOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSkill} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              {formError && (
                <div role="alert" className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-semibold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Canonical Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.canonicalName}
                    onChange={(e) => setFormState((s) => ({ ...s, canonicalName: e.target.value }))}
                    placeholder="e.g. GraphQL"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Slug {editingSkill ? '(immutable)' : '(optional auto-generated)'}
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editingSkill)}
                    value={formState.slug}
                    onChange={(e) => setFormState((s) => ({ ...s, slug: e.target.value }))}
                    placeholder="e.g. graphql"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Category *
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) => setFormState((s) => ({ ...s, category: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Demand Score (0–100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={formState.demandScore}
                    onChange={(e) => setFormState((s) => ({ ...s, demandScore: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Est. Learning Hours
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={formState.estHours}
                    onChange={(e) => setFormState((s) => ({ ...s, estHours: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Aliases (comma-separated)
                </label>
                <input
                  type="text"
                  value={formState.aliasesText}
                  onChange={(e) => setFormState((s) => ({ ...s, aliasesText: e.target.value }))}
                  placeholder="e.g. GQL, Apollo GraphQL"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Parent Skill Slug (optional)
                  </label>
                  <input
                    type="text"
                    value={formState.parentSkillSlug}
                    onChange={(e) => setFormState((s) => ({ ...s, parentSkillSlug: e.target.value }))}
                    placeholder="e.g. react"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Related Skill Slugs (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={formState.relatedSlugsText}
                    onChange={(e) => setFormState((s) => ({ ...s, relatedSlugsText: e.target.value }))}
                    placeholder="e.g. rest-apis, node-js"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Learning Tips
                </label>
                <textarea
                  rows={3}
                  value={formState.learningTips}
                  onChange={(e) => setFormState((s) => ({ ...s, learningTips: e.target.value }))}
                  placeholder="Concise study guidance or recommended project focus..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button type="button" variant="ghost" onClick={() => setIsFormOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Saving...' : editingSkill ? 'Save Changes' : 'Create Skill'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Merge Skills Confirmation Modal */}
      {isMergeOpen && mergeSource && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Merge duplicate skill"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161928] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Merge Skill: {mergeSource.canonicalName}
              </h2>
              <button
                type="button"
                aria-label="Close merge modal"
                onClick={() => setIsMergeOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmMerge} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 space-y-1">
                <p className="font-bold">Confirm Taxonomy Merge</p>
                <p>
                  Merging <strong>{mergeSource.canonicalName}</strong> ({mergeSource.slug}) will
                  transfer its aliases and related links to the target skill, update child/related
                  references and historical student profile references, and deactivate{' '}
                  <strong>{mergeSource.canonicalName}</strong> instead of deleting it.
                </p>
              </div>

              {mergeError && (
                <div role="alert" className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-semibold">
                  {mergeError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Canonical Skill (slug or ID) *
                </label>
                <input
                  type="text"
                  required
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  placeholder="e.g. react"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeConfirmed}
                  onChange={(e) => setMergeConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-slate-600 dark:text-slate-300">
                  I confirm that references and aliases will be updated and{' '}
                  <strong>{mergeSource.canonicalName}</strong> will be deactivated.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button type="button" variant="ghost" onClick={() => setIsMergeOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={merging}>
                  {merging ? 'Merging...' : 'Confirm Merge'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
