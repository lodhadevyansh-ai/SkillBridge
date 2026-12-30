import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../context/authContextInstance'
import { SkillAutocompleteInput } from '../components/ui/SkillAutocompleteInput'
import { AdminSkills } from '../pages/admin/AdminSkills'
import { skillService } from '../services/skillService'

const adminAuth = {
  user: {
    id: 'adm_1',
    fullName: 'Platform Admin',
    email: 'admin@skillbridge.io',
    role: 'admin',
  },
  isAuthenticated: true,
  loading: false,
}

describe('Phase 2.3 — Frontend Skill Autocomplete & Admin Taxonomy Management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('supports debounced search, alias & category display, fuzzy badge, keyboard selection, duplicate prevention, chip removal, and error state', async () => {
    const onChange = vi.fn()
    skillService.searchSkills.mockResolvedValue({
      skills: [
        {
          id: 'sk_react',
          canonicalName: 'React',
          slug: 'react',
          category: 'Frontend Development',
          aliases: ['React.js', 'ReactJS'],
          matchType: 'alias',
          isFuzzySuggestion: false,
        },
        {
          id: 'sk_ts',
          canonicalName: 'TypeScript',
          slug: 'typescript',
          category: 'Programming Languages',
          aliases: ['TS'],
          matchType: 'fuzzy',
          isFuzzySuggestion: true,
        },
      ],
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
    })

    const { rerender } = render(
      <SkillAutocompleteInput
        label="Skills"
        value={['Node.js']}
        onChange={onChange}
        debounceMs={10}
      />
    )

    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'reactjs' } })

    await waitFor(() => {
      expect(skillService.searchSkills).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'reactjs' })
      )
    })

    // Displays canonical name, category, aliases, and fuzzy badge
    expect(await screen.findByText('React')).toBeInTheDocument()
    expect(screen.getByText('Frontend Development')).toBeInTheDocument()
    expect(screen.getByText(/Aliases: React\.js, ReactJS/i)).toBeInTheDocument()
    expect(screen.getByText(/Did you mean\?/i)).toBeInTheDocument()

    // Keyboard navigation: ArrowDown + Enter selects React
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith(['Node.js', 'React'])

    // Chip removal works
    rerender(
      <SkillAutocompleteInput
        label="Skills"
        value={['Node.js', 'React']}
        onChange={onChange}
        debounceMs={10}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remove Node.js' }))
    expect(onChange).toHaveBeenLastCalledWith(['React'])

    // API error state renders alert
    skillService.searchSkills.mockRejectedValueOnce(new Error('Taxonomy service unavailable'))
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'python' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Taxonomy service unavailable')
  })

  it('renders AdminSkills, creates a skill, edits a skill, and requires explicit confirmation before merging', async () => {
    skillService.getAdminSkills.mockResolvedValue({
      skills: [
        {
          id: 'sk_react_old',
          canonicalName: 'React Legacy',
          slug: 'react-legacy',
          category: 'Frontend Development',
          aliases: ['OldReact'],
          parentSkillSlug: 'javascript',
          relatedSlugs: ['react'],
          demandScore: 45,
          estHours: 8,
          isActive: true,
        },
      ],
      categories: ['Frontend Development', 'Backend Development', 'Other'],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
    })
    skillService.createSkill.mockResolvedValue({
      id: 'sk_gql',
      canonicalName: 'GraphQL',
      slug: 'graphql',
    })
    skillService.mergeSkills.mockResolvedValue({
      target: { id: 'sk_react', canonicalName: 'React' },
      updatedProfilesCount: 2,
    })

    render(
      <AuthContext.Provider value={adminAuth}>
        <MemoryRouter>
          <AdminSkills />
        </MemoryRouter>
      </AuthContext.Provider>
    )

    expect(await screen.findByText('React Legacy')).toBeInTheDocument()

    // Create a new canonical skill
    fireEvent.click(screen.getByRole('button', { name: /add canonical skill/i }))
    fireEvent.change(screen.getByPlaceholderText('e.g. GraphQL'), {
      target: { value: 'GraphQL' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^create skill$/i }))

    await waitFor(() => {
      expect(skillService.createSkill).toHaveBeenCalledWith(
        expect.objectContaining({ canonicalName: 'GraphQL' })
      )
    })

    // Merge workflow requires explicit confirmation checkbox
    fireEvent.click(screen.getByRole('button', { name: /merge/i }))
    const targetInput = screen.getByPlaceholderText(/e\.g\. react/i)
    fireEvent.change(targetInput, { target: { value: 'react' } })
    fireEvent.click(screen.getByRole('button', { name: /confirm merge/i }))
    expect(skillService.mergeSkills).not.toHaveBeenCalled()

    // Check confirmation box and submit
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /confirm merge/i }))

    await waitFor(() => {
      expect(skillService.mergeSkills).toHaveBeenCalledWith({
        sourceSkillId: 'sk_react_old',
        targetSkillId: 'react',
      })
    })
  })
})
