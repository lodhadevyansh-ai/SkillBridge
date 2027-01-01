/**
 * Pure immutable helpers for optimistic Kanban board state updates and client-side filtering.
 * Structured so future Phase 5.3 Socket.IO events can apply the exact same reconciliation logic.
 */

export function applyOptimisticMove(columns, applicationId, targetStageId) {
  if (!Array.isArray(columns)) return { nextColumns: [], movedCard: null, fromStageId: null }

  let movedCard = null
  let fromStageId = null

  for (const col of columns) {
    const found = (col.candidates || []).find(
      (c) => (c.applicationId || c.id) === applicationId
    )
    if (found) {
      movedCard = found
      fromStageId = col.stageId
      break
    }
  }

  if (!movedCard || !fromStageId || fromStageId === targetStageId) {
    return { nextColumns: columns, movedCard: null, fromStageId }
  }

  const targetCol = columns.find((c) => c.stageId === targetStageId)
  if (!targetCol) {
    return { nextColumns: columns, movedCard: null, fromStageId }
  }

  const updatedCard = {
    ...movedCard,
    currentStageId: targetCol.stageId,
    stageName: targetCol.name,
    canonicalCategory: targetCol.canonicalCategory,
    updatedAt: new Date().toISOString(),
  }

  const nextColumns = columns.map((col) => {
    if (col.stageId === fromStageId) {
      const remaining = (col.candidates || []).filter(
        (c) => (c.applicationId || c.id) !== applicationId
      )
      return { ...col, candidates: remaining, count: remaining.length }
    }
    if (col.stageId === targetStageId) {
      const added = [updatedCard, ...(col.candidates || [])]
      return { ...col, candidates: added, count: added.length }
    }
    return col
  })

  return { nextColumns, movedCard: updatedCard, fromStageId }
}

export function applyOptimisticBulkMove(columns, applicationIds, targetStageId) {
  if (!Array.isArray(columns) || !Array.isArray(applicationIds) || applicationIds.length === 0) {
    return columns
  }
  const idSet = new Set(applicationIds)
  const targetCol = columns.find((c) => c.stageId === targetStageId)
  if (!targetCol) return columns

  const movedCards = []
  const stripped = columns.map((col) => {
    if (col.stageId === targetStageId) return col
    const keep = []
    for (const c of col.candidates || []) {
      const id = c.applicationId || c.id
      if (idSet.has(id)) {
        movedCards.push({
          ...c,
          currentStageId: targetCol.stageId,
          stageName: targetCol.name,
          canonicalCategory: targetCol.canonicalCategory,
          updatedAt: new Date().toISOString(),
        })
      } else {
        keep.push(c)
      }
    }
    return { ...col, candidates: keep, count: keep.length }
  })

  if (movedCards.length === 0) return columns

  return stripped.map((col) => {
    if (col.stageId !== targetStageId) return col
    const nextList = [...movedCards, ...(col.candidates || [])]
    return { ...col, candidates: nextList, count: nextList.length }
  })
}

export function filterKanbanColumns(columns, { search = '', minMatchScore = '', skill = '' } = {}) {
  const q = String(search || '').trim().toLowerCase()
  const sk = String(skill || '').trim().toLowerCase()
  const minScore = minMatchScore !== '' && minMatchScore !== null && minMatchScore !== undefined
    ? Number(minMatchScore)
    : null

  return (columns || []).map((col) => {
    const filtered = (col.candidates || []).filter((cand) => {
      if (q) {
        const hay = `${cand.candidateName || ''} ${cand.college || ''} ${cand.headline || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (minScore !== null && Number.isFinite(minScore) && minScore > 0) {
        if (typeof cand.matchScore !== 'number' || cand.matchScore < minScore) return false
      }
      if (sk) {
        const skills = Array.isArray(cand.topSkills) ? cand.topSkills : []
        if (!skills.some((s) => String(s).toLowerCase().includes(sk))) return false
      }
      return true
    })
    return {
      ...col,
      candidates: filtered,
      count: filtered.length,
    }
  })
}
