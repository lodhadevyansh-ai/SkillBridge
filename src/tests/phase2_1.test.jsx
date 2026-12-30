import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../context/authContextInstance'
import { StudentProfile } from '../pages/student/StudentProfile'
import { ResumeParseReviewModal } from '../components/profile/ResumeParseReviewModal'
import { profileService } from '../services/profileService'

const studentAuth = {
  user: {
    id: 'stu_parse_1',
    fullName: 'Aarav Sharma',
    email: 'aarav@university.edu',
    role: 'student',
    isVerified: true,
  },
  isAuthenticated: true,
  loading: false,
}

const sampleParseResult = {
  parseJobId: 'rpj-12345',
  resumeId: 'res-1',
  status: 'parsed',
  warnings: ['Verify extracted graduation years before importing.'],
  confidenceScores: {
    skills: 0.92,
    education: 0.78,
    experience: 0.85,
    projects: 0.45,
    certifications: 0.9,
  },
  extractedData: {
    skills: ['React', 'Node.js', 'MongoDB'],
    education: [
      {
        institution: 'IIT Bombay',
        degree: 'B.Tech',
        fieldOfStudy: 'Computer Science',
        startYear: '2021',
        endYear: '2025',
        grade: '9.1',
      },
    ],
    experience: [
      {
        title: 'Software Intern',
        company: 'Razorpay',
        description: 'Built payment APIs',
      },
    ],
    projects: [{ title: 'SkillBridge', description: 'Recruitment platform' }],
    certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'Amazon Web Services' }],
  },
}

describe('Phase 2.1 — Frontend AI Resume Parsing & Review Modal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('triggers resume parsing from StudentProfile, opens review modal, and merges approved sections', async () => {
    profileService.getProfile.mockResolvedValue({
      userId: 'stu_parse_1',
      fullName: 'Aarav Sharma',
      email: 'aarav@university.edu',
      headline: 'CS Student',
      skills: ['JavaScript'],
      education: [],
      experience: [],
      projects: [],
      certifications: [],
      resumes: [
        {
          id: 'res-1',
          name: 'Aarav_Resume.pdf',
          fileSizeFormatted: '210 KB',
          uploadedAt: 'Today',
          isDefault: true,
        },
      ],
      profileStrength: 45,
    })
    profileService.triggerResumeParse.mockResolvedValue(sampleParseResult)
    profileService.applyParsedProfile.mockResolvedValue({
      parseJobId: 'rpj-12345',
      status: 'verified',
      profile: { profileStrength: 85 },
    })

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter>
          <StudentProfile />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    const parseBtn = await screen.findByRole('button', { name: /Parse & Auto-Fill Profile/i })
    fireEvent.click(parseBtn)

    await waitFor(() => {
      expect(profileService.triggerResumeParse).toHaveBeenCalledWith('res-1')
      expect(screen.getByText('Review Extracted Resume Information')).toBeInTheDocument()
    })

    // Confidence indicator & warning shown
    expect(screen.getByText('High confidence')).toBeInTheDocument()
    expect(screen.getByText(/Verify extracted graduation years/i)).toBeInTheDocument()

    // Apply selected information
    fireEvent.click(screen.getByRole('button', { name: /Apply Selected Information/i }))

    await waitFor(() => {
      expect(profileService.applyParsedProfile).toHaveBeenCalledWith(
        'rpj-12345',
        expect.objectContaining({
          selectedSections: expect.arrayContaining(['skills', 'education', 'certifications']),
        })
      )
    })
  })

  it('supports editing extracted values, selective approval, deselect all, and prevents duplicate submission while applying', async () => {
    const onApply = vi.fn()
    const onClose = vi.fn()

    render(
      <ResumeParseReviewModal
        isOpen={true}
        parseResult={sampleParseResult}
        applying={false}
        onApply={onApply}
        onClose={onClose}
      />
    )

    // Remove one skill pill
    fireEvent.click(screen.getByLabelText('Remove skill MongoDB'))
    expect(screen.queryByText('MongoDB')).not.toBeInTheDocument()

    // Switch to Education tab and edit institution
    fireEvent.click(screen.getByRole('button', { name: /Education/i }))
    const instInput = screen.getByLabelText('Education 1 institution')
    fireEvent.change(instInput, { target: { value: 'IIT Delhi' } })

    // Deselect all disables Apply button
    fireEvent.click(screen.getByRole('button', { name: /Deselect All/i }))
    expect(screen.getByRole('button', { name: /Apply Selected Information/i })).toBeDisabled()

    // Select All re-enables Apply button and submits edited payload
    fireEvent.click(screen.getByRole('button', { name: /^Select All$/i }))
    fireEvent.click(screen.getByRole('button', { name: /Apply Selected Information/i }))

    expect(onApply).toHaveBeenCalledTimes(1)
    const submitted = onApply.mock.calls[0][0]
    expect(submitted.data.skills).toEqual(['React', 'Node.js'])
    expect(submitted.data.education[0].institution).toBe('IIT Delhi')

    // Cancel closes modal
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
