import { useState, useEffect, useRef, useId } from 'react'
import { Search, X, Loader2, AlertCircle, Sparkles, Plus } from 'lucide-react'
import { useDebounce } from '../../hooks/useDebounce'
import { skillService } from '../../services/skillService'

/**
 * Reusable, accessible multi-select skill autocomplete input backed by GET /api/skills/search.
 * Supports debounced search-as-you-type, stale-request cancellation, alias/category display,
 * clear fuzzy suggestion badges, keyboard navigation, duplicate prevention, and chip removal.
 */
export function SkillAutocompleteInput({
  value = [],
  onChange,
  label = '',
  placeholder = 'Search skills (e.g. React, Node.js, Docker)...',
  category = '',
  maxSkills = 30,
  disabled = false,
  allowCustomFallback = true,
  showSelectedChips = true,
  showAddButton = false,
  error = '',
  helperText = '',
  debounceMs = 200,
  className = '',
}) {
  const inputId = useId()
  const listboxId = useId()
  const containerRef = useRef(null)
  const requestSeqRef = useRef(0)

  const [query, setQuery] = useState('')
  const debouncedQuery = useDebounce(query, debounceMs)
  const [results, setResults] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)

  const selectedList = Array.isArray(value) ? value : []
  const isAtLimit = selectedList.length >= maxSkills

  const isAlreadySelected = (name) => {
    const norm = String(name || '').trim().toLowerCase()
    return selectedList.some((s) => String(s || '').trim().toLowerCase() === norm)
  }

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false)
        setActiveIndex(-1)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  // Debounced search with AbortController & stale-request sequence guard
  useEffect(() => {
    if (!isOpen || disabled) return
    const trimmed = debouncedQuery.trim()
    const seq = ++requestSeqRef.current
    const controller = new AbortController()

    let cancelled = false
    const runSearch = async () => {
      setLoading(true)
      setSearchError('')
      try {
        const res = await skillService.searchSkills({
          q: trimmed,
          category,
          limit: 10,
          signal: controller.signal,
        })
        if (cancelled || seq !== requestSeqRef.current) return
        setResults(res.skills || [])
        setActiveIndex(-1)
      } catch (err) {
        if (cancelled || seq !== requestSeqRef.current || err?.name === 'CanceledError' || err?.name === 'AbortError') {
          return
        }
        setResults([])
        setSearchError(err?.response?.data?.message || err?.message || 'Could not search skills right now.')
      } finally {
        if (!cancelled && seq === requestSeqRef.current) {
          setLoading(false)
        }
      }
    }

    runSearch()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [debouncedQuery, category, isOpen, disabled])

  const handleSelectSkill = (canonicalName) => {
    const trimmed = String(canonicalName || '').trim()
    if (!trimmed || disabled || isAtLimit) return
    if (!isAlreadySelected(trimmed)) {
      onChange?.([...selectedList, trimmed])
    }
    setQuery('')
    setActiveIndex(-1)
    setIsOpen(false)
  }

  const handleRemoveSkill = (skillToRemove) => {
    if (disabled) return
    onChange?.(selectedList.filter((s) => s !== skillToRemove))
  }

  const handleKeyDown = (e) => {
    if (disabled) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        return
      }
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (results.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1))
      }
    } else if (e.key === 'Enter') {
      if (isOpen && activeIndex >= 0 && results[activeIndex]) {
        e.preventDefault()
        handleSelectSkill(results[activeIndex].canonicalName)
      } else if (query.trim()) {
        e.preventDefault()
        // Only auto-select an exact canonical or exact alias hit on bare Enter; never silently replace ambiguous fuzzy text
        const exactHit = results.find(
          (r) =>
            !r.isFuzzySuggestion &&
            (r.matchType === 'exact' || r.matchType === 'alias' || r.matchType === 'slug')
        )
        if (exactHit) {
          handleSelectSkill(exactHit.canonicalName)
        } else if (allowCustomFallback) {
          handleSelectSkill(query.trim())
        }
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false)
      setActiveIndex(-1)
    }
  }

  return (
    <div ref={containerRef} className={`space-y-2 ${className}`}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}

      <div className="relative">
        <div className="flex gap-2 items-center">
          <div className="relative flex-1 flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              id={inputId}
              type="text"
              role="combobox"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={
                isOpen && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
              }
              aria-label={label || 'Search skills'}
              value={query}
              disabled={disabled || isAtLimit}
              onFocus={() => !disabled && setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value)
                if (!isOpen) setIsOpen(true)
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                isAtLimit ? `Maximum of ${maxSkills} skills selected` : placeholder
              }
              className="w-full pl-9 pr-9 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
            />
            {loading && (
              <Loader2
                aria-label="Searching skills"
                className="w-4 h-4 text-indigo-500 animate-spin absolute right-3"
              />
            )}
          </div>
          {showAddButton && (
            <button
              type="button"
              disabled={disabled || isAtLimit || !query.trim()}
              onClick={() => {
                if (!query.trim()) return
                const exactHit = results.find(
                  (r) =>
                    !r.isFuzzySuggestion &&
                    (r.matchType === 'exact' || r.matchType === 'alias' || r.matchType === 'slug')
                )
                if (exactHit) {
                  handleSelectSkill(exactHit.canonicalName)
                } else if (allowCustomFallback) {
                  handleSelectSkill(query.trim())
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          )}
        </div>

        {/* Dropdown suggestions */}
        {isOpen && !disabled && !isAtLimit && (
          <div
            id={listboxId}
            role="listbox"
            aria-label="Skill suggestions"
            className="absolute z-40 mt-1.5 w-full max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161928] shadow-xl py-1"
          >
            {searchError ? (
              <div
                role="alert"
                className="flex items-center gap-2 px-3.5 py-3 text-xs text-red-600 dark:text-red-400"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{searchError}</span>
              </div>
            ) : loading && results.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-400 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Searching skill taxonomy...</span>
              </div>
            ) : results.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <p>No matching canonical skills found.</p>
                {allowCustomFallback && query.trim() && (
                  <button
                    type="button"
                    onClick={() => handleSelectSkill(query.trim())}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add &ldquo;{query.trim()}&rdquo; as custom skill</span>
                  </button>
                )}
              </div>
            ) : (
              results.map((skill, idx) => {
                const alreadyAdded = isAlreadySelected(skill.canonicalName)
                const isActive = idx === activeIndex
                return (
                  <button
                    key={skill.id || skill.slug || skill.canonicalName}
                    id={`${listboxId}-option-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={alreadyAdded}
                    disabled={alreadyAdded}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelectSkill(skill.canonicalName)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-start justify-between gap-3 transition-colors ${
                      alreadyAdded
                        ? 'opacity-50 cursor-not-allowed bg-slate-50/50 dark:bg-slate-900/40'
                        : isActive
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 cursor-pointer'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {skill.canonicalName}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {skill.category}
                        </span>
                        {skill.isFuzzySuggestion && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800">
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>Did you mean?</span>
                          </span>
                        )}
                      </div>
                      {Array.isArray(skill.aliases) && skill.aliases.length > 0 && (
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          Aliases: {skill.aliases.slice(0, 4).join(', ')}
                        </p>
                      )}
                    </div>
                    {alreadyAdded && (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        Selected
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>
        )}
      </div>

      {error && <p className="text-xs text-red-500">{error}</p>}
      {!error && helperText && <p className="text-[11px] text-slate-400">{helperText}</p>}

      {/* Selected skill chips */}
      {showSelectedChips && selectedList.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1" aria-label="Selected skills">
          {selectedList.map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-lg border border-indigo-200/60 dark:border-indigo-800"
            >
              <span>{skill}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${skill}`}
                  onClick={() => handleRemoveSkill(skill)}
                  className="text-indigo-400 hover:text-indigo-700 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
