import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SkillMatchWidget } from '../components/jobs/SkillMatchWidget'

describe('Phase 2.4 — Frontend Semantic Hybrid Match Widget', () => {
  it('renders Hybrid Vector + Taxonomy mode with 4 sub-score bars, expandable breakdown, strengths, and skills', () => {
    const hybridMatch = {
      overallScore: 88,
      matchScore: 88,
      matchLevel: 'High Compatibility',
      matchingMode: 'hybrid',
      semanticAvailable: true,
      breakdown: {
        semantic: 91,
        skills: 85,
        experienceEducation: 90,
        locationMode: 100,
      },
      matchingSkills: ['React', 'Node.js'],
      missingSkills: ['Kubernetes'],
      relatedMatches: [
        {
          requiredSkill: 'Kubernetes',
          profileSkill: 'Docker',
          score: 0.4,
          explanation: '"Docker" and "Kubernetes" are related technologies in the taxonomy.',
        },
      ],
      strengths: ['Strong semantic alignment (91%) between your profile narrative/projects and the job description.'],
      considerations: ['Missing required skill: Kubernetes.'],
      suggestedImprovements: [
        { skill: 'Kubernetes', priority: 'High', estHours: 20, tip: 'Master Pods, Deployments, and Services.' },
      ],
      calculationDetails: {
        formula: 'Overall = (Semantic × 0.40) + (Taxonomy Skills × 0.35) + (Experience/Education × 0.15) + (Location/Mode × 0.10)',
      },
    }

    render(<SkillMatchWidget skillMatch={hybridMatch} />)

    expect(screen.getByText('Semantic Hybrid Match')).toBeInTheDocument()
    expect(screen.getByText('Hybrid Vector + Taxonomy')).toBeInTheDocument()
    expect(screen.getByText('88%')).toBeInTheDocument()

    // 4 sub-score bars rendered
    expect(screen.getByRole('progressbar', { name: 'Semantic Fit' })).toHaveAttribute('aria-valuenow', '91')
    expect(screen.getByRole('progressbar', { name: 'Taxonomy Skills' })).toHaveAttribute('aria-valuenow', '85')
    expect(screen.getByRole('progressbar', { name: 'Experience & Education' })).toHaveAttribute('aria-valuenow', '90')
    expect(screen.getByRole('progressbar', { name: 'Location & Work Mode' })).toHaveAttribute('aria-valuenow', '100')

    // Strengths, considerations, matching & missing skills
    expect(screen.getByText(/Strong semantic alignment/i)).toBeInTheDocument()
    expect(screen.getByText(/Missing required skill: Kubernetes/i)).toBeInTheDocument()
    expect(screen.getByText('React')).toBeInTheDocument()
    expect(screen.getByText('Node.js')).toBeInTheDocument()

    // Expandable transparent breakdown toggle
    const toggleBtn = screen.getByRole('button', { name: /transparent breakdown/i })
    fireEvent.click(toggleBtn)
    expect(screen.getByText(/How Your Score Was Calculated/i)).toBeInTheDocument()
    expect(screen.getByText(/Taxonomy Proximity Credit/i)).toBeInTheDocument()
  })

  it('renders honest Skill-based fallback matching without misleading 0% semantic score, plus loading/error/missing-profile states', () => {
    const fallbackMatch = {
      overallScore: 76,
      matchScore: 76,
      matchLevel: 'High Compatibility',
      matchingMode: 'fallback',
      semanticAvailable: false,
      fallbackReason: 'Job embedding is not yet generated.',
      breakdown: {
        semantic: null,
        skills: 80,
        experienceEducation: 70,
        locationMode: 75,
      },
      matchingSkills: ['React'],
      missingSkills: ['Docker'],
      strengths: ['Verified skills matching this role: React.'],
      considerations: ['Semantic embeddings unavailable.'],
    }

    const { rerender } = render(<SkillMatchWidget skillMatch={fallbackMatch} />)

    expect(screen.getByText('Skill-based fallback matching')).toBeInTheDocument()
    expect(screen.getByText('Unavailable (fallback)')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Semantic Fit' })).not.toHaveAttribute('aria-valuenow')

    fireEvent.click(screen.getByRole('button', { name: /transparent breakdown/i }))
    expect(screen.getByText(/Fallback reason: Job embedding is not yet generated/i)).toBeInTheDocument()

    // Loading state
    rerender(<SkillMatchWidget loading={true} />)
    expect(screen.getByLabelText(/loading compatibility analysis/i)).toBeInTheDocument()

    // Error state
    rerender(<SkillMatchWidget error="Network error" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Network error')

    // Missing profile state
    rerender(<SkillMatchWidget missingProfile={true} />)
    expect(screen.getByText(/Complete your profile for Semantic Hybrid Matching/i)).toBeInTheDocument()
  })
})
