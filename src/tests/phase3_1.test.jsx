import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { StudentApplications } from '../pages/student/StudentApplications'
import { RecruiterCandidates } from '../pages/recruiter/RecruiterCandidates'
import { applicationService } from '../services/applicationService'
import { recruiterService } from '../services/recruiterService'

vi.mock('../services/applicationService', () => ({
  applicationService: {
    getApplications: vi.fn(),
    withdrawApplication: vi.fn(),
  },
}))

describe('Phase 3.1 — Advanced Recruitment Pipeline Frontend UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('StudentApplications 7-Step Progress Stepper & Terminal Outcomes', () => {
    it('renders all 7 progression stages accurately with completed, current, and pending states', async () => {
      applicationService.getApplications.mockResolvedValue({
        applications: [
          {
            id: 'app-stu-1',
            role: 'Backend Engineer',
            company: 'Stripe',
            appliedOn: '10 Oct 2026',
            status: 'assessment',
            statusLabel: 'Assessment',
            stageHistory: [
              { fromStage: null, toStage: 'applied', timestamp: '2026-10-10T10:00:00.000Z' },
              { fromStage: 'applied', toStage: 'screening', timestamp: '2026-10-12T10:00:00.000Z' },
              { fromStage: 'screening', toStage: 'shortlisted', timestamp: '2026-10-14T10:00:00.000Z' },
              { fromStage: 'shortlisted', toStage: 'assessment', timestamp: '2026-10-16T10:00:00.000Z' },
            ],
            history: [],
          },
        ],
        stats: { total: 1, underReview: 0, shortlisted: 0, interviews: 0, selected: 0, rejected: 0, withdrawn: 0 },
      })

      render(
        <MemoryRouter>
          <StudentApplications />
        </MemoryRouter>
      )

      const stepper = await screen.findByTestId('student-pipeline-stepper')
      expect(stepper.querySelector('[data-stage="applied"]')).toHaveAttribute('data-state', 'completed')
      expect(stepper.querySelector('[data-stage="screening"]')).toHaveAttribute('data-state', 'completed')
      expect(stepper.querySelector('[data-stage="shortlisted"]')).toHaveAttribute('data-state', 'completed')
      expect(stepper.querySelector('[data-stage="assessment"]')).toHaveAttribute('data-state', 'current')
      expect(stepper.querySelector('[data-stage="interview"]')).toHaveAttribute('data-state', 'pending')
      expect(stepper.querySelector('[data-stage="offer"]')).toHaveAttribute('data-state', 'pending')
      expect(stepper.querySelector('[data-stage="hired"]')).toHaveAttribute('data-state', 'pending')
    })

    it('displays Rejected banner with rejectionReason and Withdrawn banner cleanly', async () => {
      applicationService.getApplications.mockResolvedValue({
        applications: [
          {
            id: 'app-stu-rej',
            role: 'Frontend Engineer',
            company: 'Linear',
            appliedOn: '10 Oct 2026',
            status: 'rejected',
            statusLabel: 'Rejected',
            rejectionReason: 'Seeking deeper TypeScript systems experience',
            stageHistory: [
              { fromStage: null, toStage: 'applied', timestamp: '2026-10-10T10:00:00.000Z' },
              { fromStage: 'applied', toStage: 'rejected', timestamp: '2026-10-13T10:00:00.000Z' },
            ],
            history: [],
          },
        ],
        stats: { total: 1, underReview: 0, shortlisted: 0, interviews: 0, selected: 0, rejected: 1, withdrawn: 0 },
      })

      const { unmount } = render(
        <MemoryRouter>
          <StudentApplications />
        </MemoryRouter>
      )

      const rejBanner = await screen.findByTestId('student-rejected-banner')
      expect(rejBanner).toHaveTextContent('Seeking deeper TypeScript systems experience')
      unmount()

      applicationService.getApplications.mockResolvedValue({
        applications: [
          {
            id: 'app-stu-wd',
            role: 'Data Analyst',
            company: 'Vercel',
            appliedOn: '11 Oct 2026',
            status: 'withdrawn',
            statusLabel: 'Withdrawn',
            stageHistory: [],
            history: [],
          },
        ],
        stats: { total: 1, underReview: 0, shortlisted: 0, interviews: 0, selected: 0, rejected: 0, withdrawn: 1 },
      })

      render(
        <MemoryRouter>
          <StudentApplications />
        </MemoryRouter>
      )

      expect(await screen.findByTestId('student-withdrawn-banner')).toBeInTheDocument()
    })
  })

  describe('RecruiterCandidates Pipeline Controls & Rejection Reason Modal', () => {
    it('enforces allowed next stages in dropdown, opens Rejection Reason modal, and validates required reason', async () => {
      const candidate = {
        id: 'app-rec-101',
        candidateName: 'Priya Menon',
        initials: 'PM',
        email: 'priya@iit.ac.in',
        college: 'IIT Madras',
        roleApplied: 'Backend Engineer',
        jobId: 'job-1',
        appliedDate: '12 Oct 2026',
        matchScore: 91,
        stage: 'applied',
        stageLabel: 'Applied',
        skills: ['Node.js', 'MongoDB'],
        notes: [],
        statusHistory: [],
      }

      recruiterService.getJobs.mockResolvedValue({ jobs: [{ id: 'job-1', title: 'Backend Engineer', applicantsCount: 1 }] })
      recruiterService.getCandidates.mockResolvedValue([candidate])
      recruiterService.updateCandidateStage.mockResolvedValue({
        ...candidate,
        stage: 'rejected',
        stageLabel: 'Rejected',
        rejectionReason: 'Role filled internally',
      })

      render(
        <MemoryRouter>
          <RecruiterCandidates />
        </MemoryRouter>
      )

      const stageSelect = await screen.findByLabelText('Move Application Stage')
      // From `applied`, only applied (current), screening, shortlisted, rejected are available (not hired or offer!)
      const optionValues = Array.from(stageSelect.querySelectorAll('option'))
        .map((o) => o.value)
        .filter(Boolean)
      expect(optionValues).toEqual(['applied', 'screening', 'shortlisted', 'rejected'])
      expect(optionValues).not.toContain('hired')
      expect(optionValues).not.toContain('offer')

      // Selecting Rejected opens the Rejection Reason Modal
      fireEvent.change(stageSelect, { target: { value: 'rejected' } })
      expect(await screen.findByText('Reject Candidate Application')).toBeInTheDocument()

      // Submitting empty reason shows validation error and does NOT call API
      fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }))
      expect(await screen.findByTestId('reject-reason-error')).toBeInTheDocument()
      expect(recruiterService.updateCandidateStage).not.toHaveBeenCalled()

      // Filling valid reason submits to recruiterService.updateCandidateStage
      fireEvent.change(screen.getByPlaceholderText(/Seeking more experience/i), {
        target: { value: 'Role filled internally' },
      })
      fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }))

      await waitFor(() => {
        expect(recruiterService.updateCandidateStage).toHaveBeenCalledWith('app-rec-101', 'rejected', {
          reason: 'Role filled internally',
          note: 'Role filled internally',
        })
      })
    })

    it('disables stage transitions and shows notice for terminal withdrawn applications', async () => {
      recruiterService.getJobs.mockResolvedValue({ jobs: [] })
      recruiterService.getCandidates.mockResolvedValue([
        {
          id: 'app-rec-wd',
          candidateName: 'Karan Verma',
          initials: 'KV',
          email: 'karan@bits.ac.in',
          college: 'BITS Pilani',
          roleApplied: 'Full Stack Intern',
          jobId: 'job-2',
          appliedDate: '14 Oct 2026',
          matchScore: 88,
          stage: 'withdrawn',
          stageLabel: 'Withdrawn',
          skills: ['React'],
          notes: [],
          statusHistory: [],
        },
      ])

      render(
        <MemoryRouter>
          <RecruiterCandidates />
        </MemoryRouter>
      )

      const stageSelect = await screen.findByLabelText('Move Application Stage')
      expect(stageSelect).toBeDisabled()
      expect(screen.getByTestId('terminal-stage-notice')).toHaveTextContent(
        /withdrawn by the candidate/i
      )
    })
  })
})
