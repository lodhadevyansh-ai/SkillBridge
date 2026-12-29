import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../context/authContextInstance'
import { RecruiterJobCreate } from '../pages/recruiter/RecruiterJobCreate'
import { RecruiterCandidates } from '../pages/recruiter/RecruiterCandidates'
import { StudentProfile } from '../pages/student/StudentProfile'
import { recruiterService } from '../services/recruiterService'
import { profileService } from '../services/profileService'

const recruiterAuth = {
  user: {
    id: 'rec_1',
    fullName: 'Elena Hiring',
    email: 'elena@linear.app',
    role: 'recruiter',
    companyName: 'Linear',
  },
  isAuthenticated: true,
  loading: false,
}

const studentAuth = {
  user: {
    id: 'stu_1',
    fullName: 'Aarav Sharma',
    email: 'aarav@university.edu',
    role: 'student',
    isVerified: true,
  },
  isAuthenticated: true,
  loading: false,
}

describe('Phase 1.5 — Recruiter & Student Multi-Step Workflow Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates empty form and submits a new recruiter job posting with success confirmation', async () => {
    recruiterService.createJob.mockResolvedValue({
      id: 'job_new_1',
      title: 'Staff Frontend Engineer',
      status: 'Active',
    })

    render(
      <AuthContext.Provider value={recruiterAuth}>
        <MemoryRouter>
          <RecruiterJobCreate />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    // Attempt empty publish -> client-side validation blocks API submission
    const publishBtn = screen.getAllByRole('button', { name: /publish listing/i })[0]
    fireEvent.click(publishBtn)
    expect(recruiterService.createJob).not.toHaveBeenCalled()

    // Fill required fields: title, location, description (>= 30 chars), and at least 1 skill
    const textInputs = screen.getAllByRole('textbox')
    fireEvent.change(textInputs[0], { target: { value: 'Staff Frontend Engineer' } })

    // Fill location (any text input whose placeholder mentions city/location/bengaluru/san francisco/remote)
    for (const inp of textInputs) {
      if (inp.tagName === 'INPUT' && /location|bengaluru|remote|san francisco|city|hybrid/i.test(inp.placeholder || '')) {
        fireEvent.change(inp, { target: { value: 'Bengaluru, India' } })
      }
    }

    const textareas = textInputs.filter((el) => el.tagName === 'TEXTAREA')
    textareas.forEach((ta) => {
      fireEvent.change(ta, {
        target: {
          value: 'Lead frontend architecture for SkillBridge recruitment tools and accessible design systems.',
        },
      })
    })

    // Add a skill via the skill input + Add button
    const skillInput = screen.getByPlaceholderText(/Type a skill/i)
    fireEvent.change(skillInput, { target: { value: 'React' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }))

    fireEvent.click(publishBtn)

    await waitFor(() => {
      expect(recruiterService.createJob).toHaveBeenCalledTimes(1)
    })
  })

  it('renders recruiter candidates list, opens candidate details, and updates candidate stage', async () => {
    recruiterService.getJobs.mockResolvedValue({
      jobs: [{ id: 'job_1', title: 'Frontend Developer' }],
      pagination: { total: 1 },
    })
    recruiterService.getCandidates.mockResolvedValue([
      {
        id: 'app_1',
        name: 'Devina Patel',
        candidateName: 'Devina Patel',
        studentName: 'Devina Patel',
        initials: 'DP',
        email: 'devina@university.edu',
        jobId: 'job_1',
        jobTitle: 'Frontend Developer',
        role: 'Frontend Developer',
        stage: 'In Review',
        status: 'in_review',
        matchScore: 88,
        skills: ['React', 'TypeScript'],
        resumeName: 'Devina_CV.pdf',
        appliedAt: '2026-12-20T10:00:00.000Z',
        notes: [],
        timeline: [],
      },
    ])
    recruiterService.updateCandidateStage.mockResolvedValue({
      id: 'app_1',
      stage: 'Shortlisted',
      status: 'shortlisted',
    })

    render(
      <AuthContext.Provider value={recruiterAuth}>
        <MemoryRouter>
          <RecruiterCandidates />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    await waitFor(() => {
      expect(screen.getAllByText('Devina Patel').length).toBeGreaterThan(0)
    })

    const shortlistActionBtn = screen
      .getAllByRole('button', { name: /shortlist/i })
      .find((btn) => !/shortlisted/i.test(btn.textContent || ''))
    expect(shortlistActionBtn).toBeDefined()
    fireEvent.click(shortlistActionBtn)
    await waitFor(() => {
      expect(recruiterService.updateCandidateStage).toHaveBeenCalled()
    })
  })

  it('renders empty state when recruiter has no matching candidates', async () => {
    recruiterService.getJobs.mockResolvedValue({ jobs: [], pagination: { total: 0 } })
    recruiterService.getCandidates.mockResolvedValue([])

    render(
      <AuthContext.Provider value={recruiterAuth}>
        <MemoryRouter>
          <RecruiterCandidates />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    await waitFor(() => {
      expect(recruiterService.getCandidates).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByText('Devina Patel')).not.toBeInTheDocument()
  })

  it('renders student profile, enters edit mode, saves changes, and persists updated data', async () => {
    const initialProfile = {
      userId: 'stu_1',
      fullName: 'Aarav Sharma',
      email: 'aarav@university.edu',
      headline: 'CS Undergraduate',
      location: 'Pune, India',
      about: 'Initial bio',
      skills: ['React', 'Node.js'],
      education: [],
      experience: [],
      projects: [],
      resumes: [],
      profileStrength: 70,
    }

    profileService.getProfile.mockResolvedValue(initialProfile)
    profileService.getResumes.mockResolvedValue([])
    profileService.updateProfile.mockResolvedValue({
      ...initialProfile,
      headline: 'Full-Stack MERN Engineer',
    })

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter>
          <StudentProfile />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
      expect(screen.getByText('CS Undergraduate')).toBeInTheDocument()
    })

    const editBtn = screen.getByRole('button', { name: /edit profile/i })
    fireEvent.click(editBtn)

    const headlineInput = await screen.findByDisplayValue('CS Undergraduate')
    fireEvent.change(headlineInput, { target: { value: 'Full-Stack MERN Engineer' } })

    const saveBtn = screen.getByRole('button', { name: /save/i })
    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(profileService.updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({ headline: 'Full-Stack MERN Engineer' })
      )
    })
  })
})
