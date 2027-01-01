import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { InterviewRoundsPanel } from '../components/recruiter/InterviewRoundsPanel'
import { InterviewFeedbackModal } from '../components/recruiter/InterviewFeedbackModal'
import { StudentApplications } from '../pages/student/StudentApplications'
import { interviewService } from '../services/interviewService'
import { applicationService } from '../services/applicationService'

describe('Phase 3.5 — Advanced Interview Management Frontend Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders multiple rounds in InterviewRoundsPanel, validates schedule form, handles INTERVIEW_SCHEDULE_CONFLICT preserving inputs, and reschedules', async () => {
    interviewService.getApplicationInterviews.mockResolvedValueOnce([
      {
        id: 'int_1',
        applicationId: 'app_1',
        roundNumber: 1,
        roundName: 'Technical Screen',
        scheduledAt: '2027-07-01T10:00:00.000Z',
        durationMinutes: 45,
        timezone: 'UTC',
        mode: 'video',
        meetingLink: 'https://meet.google.com/round-1',
        status: 'scheduled',
        interviewers: [{ name: 'Priya', role: 'Staff Eng' }],
        rescheduleHistory: [],
        feedback: null,
      },
      {
        id: 'int_2',
        applicationId: 'app_1',
        roundNumber: 2,
        roundName: 'System Design',
        scheduledAt: '2027-07-03T14:00:00.000Z',
        durationMinutes: 60,
        timezone: 'UTC',
        mode: 'video',
        status: 'completed',
        interviewers: [],
        rescheduleHistory: [],
        feedback: {
          overallRating: 4.5,
          recommendation: 'strong_hire',
          criteriaScores: [{ criterion: 'Technical', score: 5 }],
          summary: 'Great architecture thinking.',
        },
      },
    ])

    render(<InterviewRoundsPanel applicationId="app_1" candidateName="Alice Candidate" />)

    expect(await screen.findByText(/Round 1: Technical Screen/i)).toBeInTheDocument()
    expect(screen.getByText(/Round 2: System Design/i)).toBeInTheDocument()
    expect(screen.getByTestId('round-scorecard-2')).toHaveTextContent('Strong Hire')

    // Open schedule form & test validation
    fireEvent.click(screen.getByRole('button', { name: /Schedule Round/i }))
    fireEvent.click(screen.getByRole('button', { name: /Confirm Interview Round/i }))
    expect(await screen.findByText(/Round name is required/i)).toBeInTheDocument()

    // Simulate INTERVIEW_SCHEDULE_CONFLICT -> preserves entered inputs
    const conflictErr = new Error('Overlaps with existing interview 10:00–11:00')
    conflictErr.code = 'INTERVIEW_SCHEDULE_CONFLICT'
    interviewService.scheduleInterview.mockRejectedValueOnce(conflictErr)

    fireEvent.change(screen.getByLabelText('Round Name'), { target: { value: 'Leadership Bar Raiser' } })
    fireEvent.change(screen.getByLabelText('Interview Date'), { target: { value: '2027-07-05' } })
    fireEvent.change(screen.getByLabelText('Interview Time'), { target: { value: '10:30' } })
    fireEvent.click(screen.getByRole('button', { name: /Confirm Interview Round/i }))

    expect(await screen.findByTestId('interview-conflict-alert')).toHaveTextContent(
      /Overlaps with existing interview/i
    )
    // Input preserved!
    expect(screen.getByLabelText('Round Name')).toHaveValue('Leadership Bar Raiser')

    // Test Reschedule workflow on Round 1
    interviewService.rescheduleInterview.mockResolvedValueOnce({
      id: 'int_1',
      applicationId: 'app_1',
      roundNumber: 1,
      roundName: 'Technical Screen',
      scheduledAt: '2027-07-06T12:00:00.000Z',
      durationMinutes: 45,
      timezone: 'UTC',
      mode: 'video',
      status: 'rescheduled',
      rescheduleHistory: [
        {
          previousScheduledAt: '2027-07-01T10:00:00.000Z',
          newScheduledAt: '2027-07-06T12:00:00.000Z',
          reason: 'Panelist unavailable',
        },
      ],
      feedback: null,
    })

    fireEvent.click(screen.getByRole('button', { name: /^Reschedule$/i }))
    fireEvent.change(screen.getByLabelText('Reschedule Reason'), {
      target: { value: 'Panelist unavailable' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Save Reschedule/i }))

    await waitFor(() => {
      expect(interviewService.rescheduleInterview).toHaveBeenCalledWith(
        'int_1',
        expect.objectContaining({ reason: 'Panelist unavailable' })
      )
    })
    expect(await screen.findByText(/Panelist unavailable/i)).toBeInTheDocument()
  })

  it('validates and submits structured rubric feedback in InterviewFeedbackModal', async () => {
    const onSubmitted = vi.fn()
    const onClose = vi.fn()
    interviewService.submitFeedback.mockResolvedValueOnce({
      id: 'int_fb_1',
      roundNumber: 1,
      roundName: 'Technical Round',
      status: 'completed',
      feedback: {
        overallRating: 4.5,
        recommendation: 'strong_hire',
        summary: 'Excellent distributed systems answers.',
      },
    })

    render(
      <InterviewFeedbackModal
        isOpen
        onClose={onClose}
        onSubmitted={onSubmitted}
        interview={{
          id: 'int_fb_1',
          roundNumber: 1,
          roundName: 'Technical Round',
          feedback: null,
        }}
      />
    )

    // Blank summary rejected by validation
    fireEvent.click(screen.getByRole('button', { name: /Submit Scorecard/i }))
    expect(
      await screen.findByText(/Please provide a written evaluation summary/i)
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Technical score'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Overall Rating'), { target: { value: '4.5' } })
    fireEvent.change(screen.getByLabelText('Hiring Recommendation'), {
      target: { value: 'strong_hire' },
    })
    fireEvent.change(screen.getByLabelText('Written Summary'), {
      target: { value: 'Excellent distributed systems answers.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Scorecard/i }))

    await waitFor(() => {
      expect(interviewService.submitFeedback).toHaveBeenCalledWith(
        'int_fb_1',
        expect.objectContaining({
          overallRating: 4.5,
          recommendation: 'strong_hire',
          summary: 'Excellent distributed systems answers.',
        })
      )
    })
    expect(onSubmitted).toHaveBeenCalled()
  })

  it('renders upcoming student interview rounds in StudentApplications with Add to Calendar (.ics) and zero recruiter feedback', async () => {
    vi.spyOn(applicationService, 'getApplications').mockResolvedValueOnce({
      applications: [
        {
          id: 'app_stu_1',
          role: 'Backend Engineer',
          company: 'Acme Corp',
          status: 'interview',
          statusLabel: 'Interview',
          appliedOn: 'Jun 01, 2027',
          stageHistory: [],
        },
      ],
      stats: { total: 1, underReview: 0, shortlisted: 0, interviews: 1, selected: 0, rejected: 0, withdrawn: 0 },
    })

    interviewService.getApplicationInterviews.mockResolvedValueOnce([
      {
        id: 'int_stu_1',
        applicationId: 'app_stu_1',
        roundNumber: 1,
        roundName: 'Coding Interview',
        scheduledAt: '2027-07-10T09:00:00.000Z',
        durationMinutes: 60,
        timezone: 'UTC',
        mode: 'video',
        meetingLink: 'https://meet.google.com/coding-r1',
        instructions: 'Have your IDE ready.',
        status: 'scheduled',
      },
    ])

    render(
      <MemoryRouter>
        <StudentApplications />
      </MemoryRouter>
    )

    expect(await screen.findByText(/Round 1: Coding Interview/i)).toBeInTheDocument()
    expect(screen.getByText(/Have your IDE ready\./i)).toBeInTheDocument()

    // Ensure no internal recruiter scorecard text is displayed
    expect(screen.queryByText(/Recruiter Scorecard/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Strong Hire/i)).not.toBeInTheDocument()

    // Click Add to Calendar (.ics)
    fireEvent.click(screen.getByRole('button', { name: /Add to Calendar \(\.ics\)/i }))
    await waitFor(() => {
      expect(interviewService.downloadIcs).toHaveBeenCalledWith('int_stu_1', 1)
    })
  })
})
