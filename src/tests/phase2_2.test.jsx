import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../context/authContextInstance'
import { StudentProfile } from '../pages/student/StudentProfile'
import { ProfileCompletenessCard } from '../components/profile/ProfileCompletenessCard'
import { profileService } from '../services/profileService'

const studentAuth = {
  user: {
    id: 'stu_intel_1',
    fullName: 'Aarav Sharma',
    email: 'aarav@university.edu',
    role: 'student',
    isVerified: true,
  },
  isAuthenticated: true,
  loading: false,
}

describe('Phase 2.2 — Frontend Candidate Profile Intelligence & Completeness UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders categorized skills, verified/unverified badges, primary domain, experience summary, and triggers verify/reject actions', async () => {
    profileService.getProfile.mockResolvedValue({
      userId: 'stu_intel_1',
      fullName: 'Aarav Sharma',
      email: 'aarav@university.edu',
      headline: 'Full-Stack Developer',
      skills: ['React', 'Node.js'],
      normalizedSkills: [
        {
          id: 'ns_react',
          canonicalName: 'React',
          category: 'Frontend',
          source: 'manual',
          verified: true,
        },
        {
          id: 'ns_node_js',
          canonicalName: 'Node.js',
          category: 'Backend',
          source: 'parsed',
          verified: false,
        },
      ],
      primaryDomain: 'Full Stack Development',
      totalExperienceMonths: 18,
      profileStrength: 72,
      completeness: {
        overallScore: 72,
        sectionScores: {
          basicInfo: { score: 15, max: 15 },
          skills: { score: 8, max: 15 },
        },
        missingSections: ['projects'],
        suggestions: [
          {
            section: 'projects',
            message: 'Add at least one project with a description and technologies.',
            potentialScoreGain: 15,
            priority: 'high',
          },
        ],
      },
      education: [],
      experience: [],
      projects: [],
      certifications: [],
      resumes: [],
    })

    profileService.verifyProfileSkills.mockResolvedValue({
      normalizedSkills: [],
      profileStrength: 80,
    })

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter>
          <StudentProfile />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    // Wait for categorized skills, primary domain, and formatted experience duration
    await waitFor(() => {
      expect(screen.getByText('Frontend')).toBeInTheDocument()
      expect(screen.getByText('Backend')).toBeInTheDocument()
      expect(screen.getByText('Full Stack Development')).toBeInTheDocument()
      expect(screen.getByText('1 year and 6 months')).toBeInTheDocument()
    })

    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('Needs verification')).toBeInTheDocument()
    expect(screen.getByText('Manually added')).toBeInTheDocument()
    expect(screen.getByText('Extracted from resume')).toBeInTheDocument()

    // Click Verify on unverified parsed skill
    fireEvent.click(screen.getByRole('button', { name: /^Verify$/i }))
    await waitFor(() => {
      expect(profileService.verifyProfileSkills).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'verify',
          skillIds: ['ns_node_js'],
          canonicalNames: ['Node.js'],
        })
      )
    })

    // Click Reject on unverified parsed skill
    fireEvent.click(screen.getByRole('button', { name: /^Reject$/i }))
    await waitFor(() => {
      expect(profileService.verifyProfileSkills).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'reject',
          skillIds: ['ns_node_js'],
        })
      )
    })
  })

  it('renders ProfileCompletenessCard with score, suggestions, loading state, and error state', () => {
    const { rerender } = render(
      <ProfileCompletenessCard
        completeness={{
          overallScore: 72,
          sectionScores: {
            basicInfo: { score: 15, max: 15 },
            projects: { score: 0, max: 15 },
          },
          missingSections: ['projects'],
          suggestions: [
            {
              section: 'projects',
              message: 'Add at least one project with technologies.',
              potentialScoreGain: 15,
              priority: 'high',
            },
          ],
        }}
      />
    )

    expect(screen.getByText('72/100')).toBeInTheDocument()
    expect(screen.getByText('+15 pts')).toBeInTheDocument()
    expect(screen.getByText(/Add at least one project/i)).toBeInTheDocument()

    // Error state
    rerender(<ProfileCompletenessCard error="Service temporarily unavailable" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Service temporarily unavailable')

    // Loading state
    rerender(<ProfileCompletenessCard loading={true} />)
    expect(screen.queryByText('72/100')).not.toBeInTheDocument()
  })
})
