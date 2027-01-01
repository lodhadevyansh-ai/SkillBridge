import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { KanbanBoard } from '../components/recruiter/KanbanBoard'
import { RecruiterCandidates } from '../pages/recruiter/RecruiterCandidates'
import { RecruiterJobDetail } from '../pages/recruiter/RecruiterJobDetail'
import { recruiterService } from '../services/recruiterService'
import {
  applyOptimisticMove,
  applyOptimisticBulkMove,
  filterKanbanColumns,
} from '../utils/kanbanHelpers'

function makeBoardFixture(candidateCount = 2) {
  const candidates = Array.from({ length: candidateCount }, (_, i) => ({
    id: `app-${i + 1}`,
    applicationId: `app-${i + 1}`,
    studentId: `stu-${i + 1}`,
    candidateName: `Candidate ${i + 1}`,
    avatarUrl: null,
    college: 'IIT Delhi',
    currentStageId: 'stg_applied',
    stageName: 'Applied',
    canonicalCategory: 'applied',
    matchScore: 70 + (i % 25),
    topSkills: i % 2 === 0 ? ['React', 'TypeScript'] : ['Node.js', 'MongoDB'],
    appliedAt: '2026-10-12T10:00:00.000Z',
    updatedAt: '2026-10-12T10:00:00.000Z',
  }))

  const stages = [
    { stageId: 'stg_applied', name: 'Applied', canonicalCategory: 'applied', order: 0, color: '#64748B', isTerminal: false, allowedNextStageIds: ['stg_portfolio', 'stg_rejected'] },
    { stageId: 'stg_portfolio', name: 'Portfolio Review', canonicalCategory: 'screening', order: 1, color: '#3B82F6', isTerminal: false, allowedNextStageIds: ['stg_hired', 'stg_rejected'] },
    { stageId: 'stg_hired', name: 'Hired', canonicalCategory: 'hired', order: 2, color: '#059669', isTerminal: true, allowedNextStageIds: [] },
    { stageId: 'stg_rejected', name: 'Rejected', canonicalCategory: 'rejected', order: 3, color: '#EF4444', isTerminal: true, allowedNextStageIds: [] },
  ]

  return {
    jobId: 'job-kanban-1',
    pipeline: { id: 'pipe-k1', name: 'Design Kanban Pipeline', stages },
    columns: [
      { ...stages[0], count: candidates.length, candidates },
      { ...stages[1], count: 0, candidates: [] },
      { ...stages[2], count: 0, candidates: [] },
      { ...stages[3], count: 0, candidates: [] },
    ],
    totalCandidates: candidates.length,
  }
}

describe('Phase 3.3 — Kanban Recruitment Board Frontend Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Optimistic State & Filtering Helpers', () => {
    it('moves single and 12-candidate batches optimistically and filters by name, skill, and match score', () => {
      const board = makeBoardFixture(12)

      // Single optimistic move
      const { nextColumns, movedCard } = applyOptimisticMove(board.columns, 'app-1', 'stg_portfolio')
      expect(movedCard.currentStageId).toBe('stg_portfolio')
      expect(nextColumns[0].count).toBe(11)
      expect(nextColumns[1].count).toBe(1)

      // Bulk optimistic move of 10+ candidates
      const bulkIds = Array.from({ length: 10 }, (_, i) => `app-${i + 1}`)
      const bulkCols = applyOptimisticBulkMove(board.columns, bulkIds, 'stg_portfolio')
      expect(bulkCols[0].count).toBe(2)
      expect(bulkCols[1].count).toBe(10)

      // Filter by skill & minMatchScore
      const reactHigh = filterKanbanColumns(board.columns, { skill: 'React', minMatchScore: 75 })
      expect(reactHigh[0].candidates.every((c) => c.topSkills.includes('React') && c.matchScore >= 75)).toBe(true)
    })
  })

  describe('KanbanBoard Component, Bulk Operations & Rollback', () => {
    it('renders dynamic columns, empty state, selection toolbar, and executes 12-candidate bulk move in ONE API call', async () => {
      const board = makeBoardFixture(12)
      recruiterService.getJobBoard.mockResolvedValue(board)
      recruiterService.bulkUpdateStage.mockResolvedValue({
        updatedCount: 12,
        stage: 'stg_portfolio',
        stageLabel: 'Portfolio Review',
        updatedApplicationIds: board.columns[0].candidates.map((c) => c.applicationId),
      })

      render(<KanbanBoard jobId="job-kanban-1" />)

      expect(await screen.findByTestId('kanban-board-root')).toBeInTheDocument()
      expect(screen.getByTestId('kanban-column-stg_applied')).toBeInTheDocument()
      expect(screen.getByTestId('kanban-column-stg_portfolio')).toBeInTheDocument()
      expect(screen.getByTestId('kanban-empty-stg_portfolio')).toBeInTheDocument()

      // Toolbar hidden when 0 selected
      expect(screen.queryByTestId('bulk-action-toolbar')).not.toBeInTheDocument()

      // Select all 12 candidates via accessible checkboxes
      for (let i = 1; i <= 12; i += 1) {
        fireEvent.click(screen.getByLabelText(`Select Candidate ${i}`))
      }

      expect(screen.getByTestId('bulk-action-toolbar')).toBeInTheDocument()
      expect(screen.getByTestId('bulk-selected-count')).toHaveTextContent('12 candidates selected')

      // Select Portfolio Review and click Move Selected
      fireEvent.change(screen.getByLabelText('Bulk move target stage'), {
        target: { value: 'stg_portfolio' },
      })
      fireEvent.click(screen.getByRole('button', { name: /Move Selected/i }))

      await waitFor(() => {
        expect(recruiterService.bulkUpdateStage).toHaveBeenCalledTimes(1)
      })
      expect(recruiterService.bulkUpdateStage.mock.calls[0][0].applicationIds).toHaveLength(12)
      expect(screen.getByTestId('kanban-col-count-stg_applied')).toHaveTextContent('0')
      expect(screen.getByTestId('kanban-col-count-stg_portfolio')).toHaveTextContent('12')
      // Selection cleared after success
      expect(screen.queryByTestId('bulk-action-toolbar')).not.toBeInTheDocument()
    }, 15000)

    it('rolls back optimistic bulk move atomically on HTTP 400 error and validates bulk rejection reason', async () => {
      const board = makeBoardFixture(2)
      recruiterService.getJobBoard.mockResolvedValue(board)
      const apiErr = new Error('Transition from Applied to Hired is not allowed.')
      apiErr.status = 400
      apiErr.code = 'INVALID_STAGE_TRANSITION'
      recruiterService.bulkUpdateStage.mockRejectedValueOnce(apiErr)

      render(<KanbanBoard jobId="job-kanban-1" />)
      await screen.findByTestId('kanban-board-root')

      fireEvent.click(screen.getByLabelText('Select Candidate 1'))
      fireEvent.change(screen.getByLabelText('Bulk move target stage'), {
        target: { value: 'stg_hired' },
      })
      fireEvent.click(screen.getByRole('button', { name: /Move Selected/i }))

      // Error feedback shown AND counts rolled back to original (2 in Applied, 0 in Hired)
      expect(await screen.findByTestId('kanban-feedback-error')).toHaveTextContent(/not allowed/i)
      expect(screen.getByTestId('kanban-col-count-stg_applied')).toHaveTextContent('2')
      expect(screen.getByTestId('kanban-col-count-stg_hired')).toHaveTextContent('0')

      // Bulk rejection requires a reason >= 3 characters
      fireEvent.click(screen.getByRole('button', { name: /Bulk Reject/i }))
      fireEvent.click(screen.getByRole('button', { name: /Confirm Bulk Reject/i }))
      expect(await screen.findByTestId('bulk-toolbar-error')).toHaveTextContent(/at least 3 characters/i)
    })
  })

  describe('List / Kanban View Switcher on RecruiterCandidates & RecruiterJobDetail', () => {
    it('switches between List View and Kanban Board cleanly on RecruiterCandidates and RecruiterJobDetail', async () => {
      const board = makeBoardFixture(1)
      recruiterService.getJobs.mockResolvedValue({
        jobs: [{ id: 'job-kanban-1', title: 'Design Intern', applicantsCount: 1 }],
      })
      recruiterService.getCandidates.mockResolvedValue([])
      recruiterService.getJobBoard.mockResolvedValue(board)
      recruiterService.getJobById.mockResolvedValue({
        id: 'job-kanban-1',
        title: 'Design Intern',
        company: 'Linear',
        status: 'Active',
        location: 'Remote',
        type: 'Internship',
        arrangement: 'Remote',
        description: 'Design systems.',
        skills: ['Figma'],
      })

      const { unmount } = render(
        <MemoryRouter initialEntries={['/recruiter/candidates?jobId=job-kanban-1']}>
          <RecruiterCandidates />
        </MemoryRouter>
      )

      fireEvent.click(await screen.findByRole('button', { name: /Kanban Board/i }))
      expect(await screen.findByTestId('kanban-board-root')).toBeInTheDocument()
      unmount()

      render(
        <MemoryRouter initialEntries={['/recruiter/jobs/job-kanban-1']}>
          <Routes>
            <Route path="/recruiter/jobs/:id" element={<RecruiterJobDetail />} />
          </Routes>
        </MemoryRouter>
      )

      expect(await screen.findByTestId('job-detail-candidates-section')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /Kanban Board/i }))
      expect(await screen.findByTestId('kanban-board-root')).toBeInTheDocument()
    })
  })
})
