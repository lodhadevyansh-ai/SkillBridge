import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../context/authContextInstance'
import { StudentSkillGap } from '../pages/student/StudentSkillGap'
import { SkillMatchWidget } from '../components/jobs/SkillMatchWidget'
import { studentService } from '../services/studentService'

const studentAuth = {
  user: {
    id: 'stu_gap_1',
    fullName: 'Aarav Learner',
    email: 'aarav@university.edu',
    role: 'student',
  },
  isAuthenticated: true,
  loading: false,
}

const sampleRoadmap = {
  id: 'rm_123',
  mode: 'role',
  targetRole: 'Frontend Developer',
  targetJobId: null,
  jobsAnalyzedCount: 5,
  coveragePercent: 40,
  matchedMandatorySkills: ['JavaScript'],
  missingMandatorySkills: ['React', 'Next.js'],
  matchedPreferredSkills: [],
  missingPreferredSkills: ['Docker'],
  totalEstimatedHours: 50,
  missingSkills: [
    {
      skillSlug: 'react',
      canonicalName: 'React',
      category: 'Frontend Development',
      priority: 'High',
      priorityScore: 90,
      isMandatory: true,
      isPrerequisite: false,
      demandFrequency: 100,
      jobsRequiringCount: 5,
      estHours: 30,
      status: 'pending',
      syncedToProfile: false,
      prerequisites: [],
      milestones: [
        { title: 'Components, JSX & Props', description: 'Build functional components.', estimatedHours: 6, order: 1, status: 'pending' },
        { title: 'Hooks & Lifecycle Concepts', description: 'Use React hooks cleanly.', estimatedHours: 6, order: 2, status: 'pending' },
      ],
    },
    {
      skillSlug: 'next-js',
      canonicalName: 'Next.js',
      category: 'Frontend Development',
      priority: 'Medium',
      priorityScore: 65,
      isMandatory: true,
      isPrerequisite: false,
      demandFrequency: 60,
      jobsRequiringCount: 3,
      estHours: 20,
      status: 'completed',
      syncedToProfile: false,
      prerequisites: ['react'],
      milestones: [
        { title: 'App Router & File-Based Routing', description: 'Configure layouts.', estimatedHours: 10, order: 1, status: 'completed' },
      ],
    },
  ],
}

describe('Phase 2.6 — Frontend Skill Gap Analysis & Learning Roadmap UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders prerequisite-ordered roadmap, expands milestones, updates progress, and syncs completed skill to profile', async () => {
    studentService.getSkillGapAnalysis.mockResolvedValue({
      roadmap: sampleRoadmap,
      supportedRoles: ['Frontend Developer', 'Backend Developer'],
    })
    studentService.updateRoadmapSkillProgress.mockResolvedValueOnce({
      roadmap: {
        ...sampleRoadmap,
        missingSkills: sampleRoadmap.missingSkills.map((s) =>
          s.skillSlug === 'react' ? { ...s, status: 'in_progress' } : s
        ),
      },
      profileSynced: false,
    })
    studentService.updateRoadmapSkillProgress.mockResolvedValueOnce({
      roadmap: {
        ...sampleRoadmap,
        missingSkills: sampleRoadmap.missingSkills.map((s) =>
          s.skillSlug === 'next-js' ? { ...s, syncedToProfile: true } : s
        ),
      },
      profileSynced: true,
    })

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter initialEntries={['/student/skill-gap?role=Frontend%20Developer']}>
          <StudentSkillGap />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(await screen.findByText('Frontend Developer Track')).toBeInTheDocument()
    expect(screen.getByText('40%')).toBeInTheDocument()
    expect(screen.getByText('50h')).toBeInTheDocument()
    expect(screen.getByText('React')).toBeInTheDocument()
    expect(screen.getByText('Next.js')).toBeInTheDocument()

    // Expand milestones for React
    const milestoneBtns = screen.getAllByRole('button', { name: /milestones/i })
    fireEvent.click(milestoneBtns[0])
    expect(screen.getByText(/1\. Components, JSX & Props/i)).toBeInTheDocument()
    expect(screen.getByText(/2\. Hooks & Lifecycle Concepts/i)).toBeInTheDocument()

    // Start learning React -> calls PATCH API
    fireEvent.click(screen.getByRole('button', { name: /start learning/i }))
    await waitFor(() => {
      expect(studentService.updateRoadmapSkillProgress).toHaveBeenCalledWith('rm_123', 'react', {
        status: 'in_progress',
        syncToProfile: false,
      })
    })

    // Add completed Next.js to Profile -> calls PATCH API with syncToProfile: true
    fireEvent.click(screen.getByRole('button', { name: /add to profile/i }))
    await waitFor(() => {
      expect(studentService.updateRoadmapSkillProgress).toHaveBeenCalledWith('rm_123', 'next-js', {
        status: 'completed',
        syncToProfile: true,
      })
    })
  })

  it('renders error state on API failure and SkillMatchWidget displays Generate Learning Roadmap CTA linking to /student/skill-gap?jobId=', async () => {
    studentService.getSkillGapAnalysis.mockRejectedValueOnce(new Error('Job is no longer active'))

    render(
      <AuthContext.Provider value={studentAuth}>
        <MemoryRouter initialEntries={['/student/skill-gap?jobId=job_closed']}>
          <StudentSkillGap />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('Job is no longer active')

    render(
      <MemoryRouter>
        <SkillMatchWidget
          jobId="job_active_1"
          skillMatch={{
            overallScore: 78,
            matchingMode: 'hybrid',
            semanticAvailable: true,
            breakdown: { semantic: 80, skills: 75, experienceEducation: 80, locationMode: 100 },
            matchingSkills: ['React'],
            missingSkills: ['Docker'],
          }}
        />
      </MemoryRouter>
    )

    const ctaLink = screen.getByRole('link', { name: /generate learning roadmap/i })
    expect(ctaLink).toHaveAttribute('href', '/student/skill-gap?jobId=job_active_1')
  })
})
