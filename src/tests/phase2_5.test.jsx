import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../context/authContextInstance'
import { StudentDashboard } from '../pages/student/StudentDashboard'
import { StudentJobs } from '../pages/student/StudentJobs'
import { studentService } from '../services/studentService'

const studentAuth = {
  user: {
    id: 'stu_rec_1',
    fullName: 'Riya Patel',
    email: 'riya@university.edu',
    role: 'student',
  },
  isAuthenticated: true,
  loading: false,
}

const sampleRecommendations = {
  recommendations: [
    {
      job: {
        id: 'rec_job_1',
        title: 'Full-Stack React Engineer',
        company: 'Vercel',
        location: 'Remote',
        arrangement: 'Remote',
        type: 'Full-time',
        stipend: '₹18–24 LPA',
        skills: ['React', 'Node.js', 'TypeScript'],
        isSaved: false,
      },
      matchScore: 91,
      rankPosition: 1,
      impressionId: 'imp_test_1',
      matchingMode: 'hybrid',
      reasons: [
        'Verified skills matching this role: React, Node.js.',
        'Remote work arrangement is compatible regardless of your city.',
      ],
      matchedSkills: ['React', 'Node.js'],
      missingSkills: ['Kubernetes'],
    },
  ],
  recommendationMode: 'personalized',
  retrievalMode: 'mongodb_fallback',
  profileCompletionPrompt: false,
  pagination: { page: 1, limit: 4, total: 1, totalPages: 1 },
}

describe('Phase 2.5 — Frontend Personalized Job Recommendations & Feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders live personalized recommendation cards on StudentDashboard with reasons, missing skills, and immediate Not Interested dismissal', async () => {
    studentService.getRecommendations.mockResolvedValueOnce(sampleRecommendations)

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter>
          <StudentDashboard />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(await screen.findByText('Full-Stack React Engineer')).toBeInTheDocument()
    expect(screen.getByText('91% match')).toBeInTheDocument()
    expect(screen.getByText(/Verified skills matching this role: React, Node\.js\./i)).toBeInTheDocument()
    expect(screen.getByText('Kubernetes')).toBeInTheDocument()

    // Dismissing removes the card immediately and submits dismiss feedback
    const dismissBtn = screen.getByRole('button', { name: /not interested/i })
    fireEvent.click(dismissBtn)

    await waitFor(() => {
      expect(screen.queryByText('Full-Stack React Engineer')).not.toBeInTheDocument()
      expect(studentService.submitRecommendationFeedback).toHaveBeenCalledWith(
        'rec_job_1',
        'dismiss',
        'not_interested',
        expect.objectContaining({ impressionId: 'imp_test_1', rankPosition: 1 })
      )
    })
  })

  it('displays cold-start starter banner on StudentDashboard when profile is incomplete', async () => {
    studentService.getRecommendations.mockResolvedValueOnce({
      ...sampleRecommendations,
      recommendations: [
        {
          ...sampleRecommendations.recommendations[0],
          matchScore: null,
          matchingMode: 'cold_start',
        },
      ],
      recommendationMode: 'cold_start',
      profileCompletionPrompt: true,
    })

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter>
          <StudentDashboard />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(await screen.findByText(/Starter Feed/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Add skills or upload a resume to unlock personalized match scores/i)
    ).toBeInTheDocument()
  })

  it('supports "Recommended for You" sort mode on StudentJobs with reason chips and dismissal', async () => {
    studentService.getRecommendations.mockResolvedValueOnce(sampleRecommendations)

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter>
          <StudentJobs />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    // Switch Sort by dropdown to "Recommended for You"
    const sortSelect = screen.getByDisplayValue('Recommended')
    fireEvent.change(sortSelect, { target: { value: 'recommended_for_you' } })

    expect(await screen.findByText('Full-Stack React Engineer')).toBeInTheDocument()
    expect(screen.getByText('91% match')).toBeInTheDocument()
    expect(
      screen.getByText(/Verified skills matching this role: React, Node\.js\./i)
    ).toBeInTheDocument()

    // Dismiss removes card immediately
    fireEvent.click(screen.getByRole('button', { name: /not interested/i }))
    await waitFor(() => {
      expect(screen.queryByText('Full-Stack React Engineer')).not.toBeInTheDocument()
    })
  })
})
