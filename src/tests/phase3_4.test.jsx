import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AssessmentManagerModal } from '../components/recruiter/AssessmentManagerModal'
import { AssessmentGradingDrawer } from '../components/recruiter/AssessmentGradingDrawer'
import { StudentAssessments } from '../pages/student/StudentAssessments'
import { recruiterService } from '../services/recruiterService'
import { studentService } from '../services/studentService'

describe('Phase 3.4 — Assessment Management Frontend Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates and creates an assessment in AssessmentManagerModal and assigns to selected candidates', async () => {
    recruiterService.createAssessment.mockResolvedValue({
      id: 'asmt-101',
      title: 'React Coding Task',
      type: 'coding',
      maxScore: 100,
      passingScore: 70,
    })
    recruiterService.assignAssessment.mockResolvedValue({ assignedCount: 1, submissions: [] })

    const onCreated = vi.fn()
    render(
      <AssessmentManagerModal
        isOpen={true}
        onClose={vi.fn()}
        jobId="job-1"
        existingAssessments={[]}
        candidates={[{ id: 'app-1', candidateName: 'Priya Nair', stageLabel: 'Shortlisted' }]}
        onAssessmentCreated={onCreated}
      />
    )

    // Validation error on empty submit
    const submitBtn = screen.getAllByRole('button', { name: /Create Assessment/i })[1]
    fireEvent.click(submitBtn)
    expect(await screen.findByTestId('assessment-modal-error')).toHaveTextContent(/at least 3 characters/i)

    // Fill valid fields
    fireEvent.change(screen.getByLabelText(/Assessment Title/i), {
      target: { value: 'React Coding Task' },
    })
    fireEvent.change(screen.getByLabelText(/Instructions/i), {
      target: { value: 'Build a responsive dashboard component with tests.' },
    })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(recruiterService.createAssessment).toHaveBeenCalledTimes(1)
    })
    expect(onCreated).toHaveBeenCalled()
    expect(await screen.findByTestId('assessment-modal-success')).toHaveTextContent(/React Coding Task/i)
  })

  it('renders AssessmentGradingDrawer with live pass preview, rubric inputs, and submits grade', async () => {
    recruiterService.gradeSubmission.mockResolvedValue({
      submission: { id: 'sub-1', status: 'graded', score: 85, passed: true },
      autoAdvanceResult: { attempted: true, advanced: true, targetStageName: 'Interview' },
      message: 'Submission graded and candidate automatically advanced to Interview.',
    })

    render(
      <AssessmentGradingDrawer
        isOpen={true}
        onClose={vi.fn()}
        submission={{
          id: 'sub-1',
          candidateName: 'Aarav Patel',
          assessmentTitle: 'Backend API Challenge',
          submissionUrl: 'https://github.com/aarav/api-task',
          submissionNotes: 'Added unit tests.',
          maxScore: 100,
          passingScore: 60,
        }}
      />
    )

    expect(screen.getByTestId('assessment-grading-drawer')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Score \(0/i), { target: { value: '85' } })
    expect(screen.getByText('Will Pass')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Submit Grade/i }))
    expect(await screen.findByTestId('grading-drawer-result')).toHaveTextContent(/automatically advanced to Interview/i)
  })

  it('renders StudentAssessments with tabs, pending submission form, graded rubric, and expired notice', async () => {
    const futureDue = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
    const pastDue = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()

    studentService.getAssessments.mockResolvedValue({
      assessments: [
        {
          id: 'sub-pending',
          submissionId: 'sub-pending',
          title: 'Frontend UI Task',
          type: 'design',
          jobTitle: 'Product Designer',
          company: 'Linear',
          instructions: 'Submit a Figma prototype link.',
          resourceLinks: ['https://figma.com/file/starter'],
          maxScore: 100,
          passingScore: 70,
          status: 'assigned',
          dueAt: futureDue,
        },
        {
          id: 'sub-graded',
          submissionId: 'sub-graded',
          title: 'SQL Case Study',
          type: 'case_study',
          jobTitle: 'Data Analyst',
          company: 'Stripe',
          instructions: 'Analyze funnel retention.',
          maxScore: 100,
          passingScore: 60,
          status: 'graded',
          score: 92,
          passed: true,
          feedback: 'Insightful cohort breakdown.',
          rubricBreakdown: [{ criterion: 'SQL Accuracy', score: 5, maxScore: 5, comment: 'Spot on' }],
          dueAt: futureDue,
          gradedAt: futureDue,
        },
        {
          id: 'sub-expired',
          submissionId: 'sub-expired',
          title: 'Expired Challenge',
          type: 'coding',
          jobTitle: 'Backend Dev',
          company: 'Vercel',
          instructions: 'Build an API.',
          maxScore: 100,
          passingScore: 60,
          status: 'expired',
          dueAt: pastDue,
        },
      ],
    })
    studentService.submitAssessment.mockResolvedValue({
      id: 'sub-pending',
      status: 'submitted',
      submissionUrl: 'https://figma.com/file/my-solution',
      submittedAt: new Date().toISOString(),
    })

    render(
      <MemoryRouter>
        <StudentAssessments />
      </MemoryRouter>
    )

    expect(await screen.findByTestId('student-assessment-card-sub-pending')).toBeInTheDocument()
    expect(screen.getByText(/Final Score: 92 \/ 100/i)).toBeInTheDocument()
    expect(screen.getByText(/Expired assessments can no longer be submitted/i)).toBeInTheDocument()

    // Submit pending assessment
    fireEvent.change(screen.getByLabelText(/Submission URL/i), {
      target: { value: 'https://figma.com/file/my-solution' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Assessment/i }))

    await waitFor(() => {
      expect(studentService.submitAssessment).toHaveBeenCalledWith('sub-pending', {
        submissionUrl: 'https://figma.com/file/my-solution',
        submissionNotes: '',
      })
    })
    expect(await screen.findByTestId('student-assessment-success')).toHaveTextContent(/Frontend UI Task/i)

    // Switch filter tab -> triggers getAssessments({ status: 'graded' })
    fireEvent.click(screen.getByRole('tab', { name: 'Graded' }))
    await waitFor(() => {
      expect(studentService.getAssessments).toHaveBeenCalledWith({ status: 'graded' })
    })
  })
})
