import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PipelineBuilderModal } from '../components/recruiter/PipelineBuilderModal'
import { createDefaultClientStages } from '../constants/pipelineDefaults'
import { RecruiterJobCreate } from '../pages/recruiter/RecruiterJobCreate'
import { RecruiterJobDetail } from '../pages/recruiter/RecruiterJobDetail'
import { recruiterService } from '../services/recruiterService'
import { AuthContext } from '../context/authContextInstance'

const MOCK_DESIGN_TEMPLATE = {
  id: 'pipe_design_1',
  name: 'Design Intern Pipeline',
  stages: [
    { stageId: 'stg_applied', name: 'Applied', canonicalCategory: 'applied', order: 0, color: '#64748B', isTerminal: false, allowedNextStageIds: ['stg_portfolio'], autoNotifyCandidate: false },
    { stageId: 'stg_portfolio', name: 'Portfolio Review', canonicalCategory: 'screening', order: 1, color: '#3B82F6', isTerminal: false, allowedNextStageIds: ['stg_hired'], autoNotifyCandidate: true },
    { stageId: 'stg_hired', name: 'Hired', canonicalCategory: 'hired', order: 2, color: '#059669', isTerminal: true, allowedNextStageIds: [], autoNotifyCandidate: true },
  ],
}

describe('Phase 3.2 — Configurable Hiring Stages Frontend UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('PipelineBuilderModal', () => {
    it('supports adding, renaming (preserving stageId), changing canonical category, reordering, deleting unused stage, and saving', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined)
      const onClose = vi.fn()

      render(
        <PipelineBuilderModal
          isOpen={true}
          onClose={onClose}
          initialPipeline={MOCK_DESIGN_TEMPLATE}
          onSave={onSave}
        />
      )

      expect(screen.getByTestId('pipeline-builder-modal')).toBeInTheDocument()

      // Rename stage 2 ("Portfolio Review" -> "Case Study Review")
      const stage2Input = screen.getByLabelText('Stage name 2')
      fireEvent.change(stage2Input, { target: { value: 'Case Study Review' } })

      // Change canonical category of stage 2 to 'assessment'
      const stage2Category = screen.getByLabelText('Canonical category 2')
      fireEvent.change(stage2Category, { target: { value: 'assessment' } })

      // Add a new custom stage
      fireEvent.click(screen.getByRole('button', { name: /Add Stage/i }))
      expect(screen.getByText('4 stages configured')).toBeInTheDocument()

      // Reorder: move stage 3 ("New Custom Stage") up to position 2
      fireEvent.click(screen.getByLabelText('Move New Custom Stage up'))

      // Delete the newly added unused stage with confirmation
      fireEvent.click(screen.getByLabelText('Delete New Custom Stage'))
      fireEvent.click(screen.getByRole('button', { name: /Confirm Delete/i }))
      expect(screen.getByText('3 stages configured')).toBeInTheDocument()

      // Save pipeline
      fireEvent.click(screen.getByRole('button', { name: /Save Pipeline/i }))

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledTimes(1)
      })
      const [savedPayload] = onSave.mock.calls[0]
      expect(savedPayload.stages[1].stageId).toBe('stg_portfolio') // stageId preserved!
      expect(savedPayload.stages[1].name).toBe('Case Study Review')
      expect(savedPayload.stages[1].canonicalCategory).toBe('assessment')
      expect(onClose).toHaveBeenCalled()
    })

    it('displays server-side 409 STAGE_HAS_ACTIVE_CANDIDATES conflict without closing modal', async () => {
      const conflictErr = new Error('Cannot delete stage with 2 active candidates.')
      conflictErr.status = 409
      conflictErr.code = 'STAGE_HAS_ACTIVE_CANDIDATES'
      const onSave = vi.fn().mockRejectedValue(conflictErr)
      const onClose = vi.fn()

      render(
        <PipelineBuilderModal
          isOpen={true}
          onClose={onClose}
          initialPipeline={{ name: 'Active Pipeline', stages: createDefaultClientStages() }}
          onSave={onSave}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Save Pipeline/i }))

      const alert = await screen.findByTestId('pipeline-builder-error')
      expect(alert).toHaveTextContent(/Cannot delete stage with 2 active candidates/i)
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  describe('RecruiterJobCreate & RecruiterJobDetail Pipeline Integration', () => {
    it('loads saved templates on RecruiterJobCreate and previews selected template stages', async () => {
      recruiterService.listPipelines.mockResolvedValue({
        pipelines: [MOCK_DESIGN_TEMPLATE],
        pagination: { total: 1 },
      })

      render(
        <AuthContext.Provider value={{ user: { id: 'rec-1', role: 'recruiter', companyName: 'Linear' } }}>
          <MemoryRouter>
            <RecruiterJobCreate />
          </MemoryRouter>
        </AuthContext.Provider>
      )

      expect(await screen.findByTestId('job-create-pipeline-section')).toBeInTheDocument()
      const templateSelect = await screen.findByLabelText(/Pipeline Template/i)
      await waitFor(() => {
        expect(screen.getByText(/Design Intern Pipeline/i)).toBeInTheDocument()
      })

      fireEvent.change(templateSelect, { target: { value: 'pipe_design_1' } })
      expect(await screen.findByText('Portfolio Review')).toBeInTheDocument()
    })

    it('displays assigned pipeline on RecruiterJobDetail and opens Pipeline Builder on Edit', async () => {
      recruiterService.getJobById.mockResolvedValue({
        id: 'job-99',
        title: 'Design Intern',
        company: 'Linear',
        status: 'Active',
        location: 'Remote',
        type: 'Internship',
        arrangement: 'Remote',
        description: 'Build design systems.',
        skills: ['Figma'],
      })
      recruiterService.getJobPipeline.mockResolvedValue(MOCK_DESIGN_TEMPLATE)
      recruiterService.listPipelines.mockResolvedValue({ pipelines: [MOCK_DESIGN_TEMPLATE] })

      render(
        <MemoryRouter initialEntries={['/recruiter/jobs/job-99']}>
          <Routes>
            <Route path="/recruiter/jobs/:id" element={<RecruiterJobDetail />} />
          </Routes>
        </MemoryRouter>
      )

      const pipelineCard = await screen.findByTestId('job-detail-pipeline-card')
      expect(pipelineCard).toHaveTextContent('Design Intern Pipeline')
      expect(pipelineCard).toHaveTextContent('Portfolio Review')

      fireEvent.click(screen.getByRole('button', { name: /Edit Pipeline/i }))
      expect(await screen.findByTestId('pipeline-builder-modal')).toBeInTheDocument()
    })
  })
})
