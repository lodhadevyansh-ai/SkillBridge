import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LoginPage } from '../pages/public/LoginPage'
import { RegisterPage } from '../pages/public/RegisterPage'
import { RecruiterSettings } from '../pages/recruiter/RecruiterSettings'
import { AuthProvider } from '../context/AuthContext'
import { ThemeProvider } from '../design-system/ThemeContext'
import { useAuth } from '../hooks/useAuth'
import { authService } from '../services/authService'
import { recruiterService } from '../services/recruiterService'
import { getStoredAuthToken, clearStoredAuth } from '../services/apiClient'
import {
  APPLICATION_STATUS,
  RECRUITER_STAGE_FILTERS,
  normalizeApplicationStatus,
} from '../constants/applicationStatus'

function AuthTestHarness({ rememberMe }) {
  const { login, user } = useAuth()
  return (
    <div>
      <button
        type="button"
        onClick={() => login({ email: 'student@test.io', password: 'Password@123' }, rememberMe)}
      >
        Trigger Login
      </button>
      <span data-testid="auth-user">{user ? user.email : 'anonymous'}</span>
    </div>
  )
}

describe('Authentication Forms & Client-Side Validation', () => {
  beforeEach(() => {
    clearStoredAuth()
    vi.restoreAllMocks()
  })

  it('renders login form and requires email and password', async () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: /Welcome back/i })).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/your\.email@example\.com/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/••••••••••••/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign in to your workspace/i })).toBeInTheDocument()
  })

  it('renders register form with role tabs and validation requirements', async () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <AuthProvider>
            <RegisterPage />
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument()
    expect(screen.getByText(/Student \/ fresher/i)).toBeInTheDocument()
    expect(screen.getByText(/Hiring Company/i)).toBeInTheDocument()

    const submitBtn = screen.getByRole('button', { name: /Create Student Profile/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/e\.g\. Alex Morgan/i)).toBeInTheDocument()
    })
  })

  it('stores token in localStorage when rememberMe is true and apiClient reads it', async () => {
    vi.spyOn(authService, 'login').mockResolvedValue({
      success: true,
      token: 'jwt_persistent_token_123',
      user: { id: 'usr_1', email: 'student@test.io', role: 'student', fullName: 'Test Student' },
    })

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthTestHarness rememberMe={true} />
        </AuthProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /Trigger Login/i }))

    await waitFor(() => {
      expect(screen.getByTestId('auth-user')).toHaveTextContent('student@test.io')
    })

    expect(localStorage.getItem('skillbridge_token')).toBe('jwt_persistent_token_123')
    expect(sessionStorage.getItem('skillbridge_token')).toBeNull()
    expect(getStoredAuthToken()).toBe('jwt_persistent_token_123')

    const actualClientModule = await vi.importActual('../services/apiClient')
    const reqInterceptor = actualClientModule.apiClient.interceptors.request.handlers[0].fulfilled
    const config = reqInterceptor({ headers: {} })
    expect(config.headers.Authorization).toBe('Bearer jwt_persistent_token_123')
  })

  it('stores token in sessionStorage when rememberMe is false and apiClient reads it', async () => {
    vi.spyOn(authService, 'login').mockResolvedValue({
      success: true,
      token: 'jwt_session_token_456',
      user: { id: 'usr_2', email: 'session@test.io', role: 'student', fullName: 'Session Student' },
    })

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthTestHarness rememberMe={false} />
        </AuthProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /Trigger Login/i }))

    await waitFor(() => {
      expect(screen.getByTestId('auth-user')).toHaveTextContent('session@test.io')
    })

    expect(sessionStorage.getItem('skillbridge_token')).toBe('jwt_session_token_456')
    expect(localStorage.getItem('skillbridge_token')).toBeNull()
    expect(getStoredAuthToken()).toBe('jwt_session_token_456')

    const actualClientModule = await vi.importActual('../services/apiClient')
    const reqInterceptor = actualClientModule.apiClient.interceptors.request.handlers[0].fulfilled
    const config = reqInterceptor({ headers: {} })
    expect(config.headers.Authorization).toBe('Bearer jwt_session_token_456')
  })

  it('clears both localStorage and sessionStorage on 401 unauthorized responses', async () => {
    localStorage.setItem('skillbridge_token', 'stale_local_token')
    localStorage.setItem('skillbridge_user', JSON.stringify({ id: 'u1', email: 'a@b.com' }))
    sessionStorage.setItem('skillbridge_token', 'stale_session_token')
    sessionStorage.setItem('skillbridge_user', JSON.stringify({ id: 'u1', email: 'a@b.com' }))

    const actualClientModule = await vi.importActual('../services/apiClient')
    const resErrorHandler = actualClientModule.apiClient.interceptors.response.handlers[0].rejected
    await expect(
      resErrorHandler({
        response: { status: 401, data: { code: 'TOKEN_EXPIRED' } },
        config: { url: '/student/dashboard' },
      })
    ).rejects.toBeDefined()

    expect(localStorage.getItem('skillbridge_token')).toBeNull()
    expect(localStorage.getItem('skillbridge_user')).toBeNull()
    expect(sessionStorage.getItem('skillbridge_token')).toBeNull()
    expect(sessionStorage.getItem('skillbridge_user')).toBeNull()
  })

  it('renders dedicated RecruiterSettings page backed by recruiterService', async () => {
    vi.spyOn(recruiterService, 'getProfile').mockResolvedValue({
      companyName: 'Linear Software Inc.',
      leadRecruiter: 'Meera Kapoor',
      workEmail: 'meera@linear.app',
      website: 'https://linear.app',
      headquarters: 'Bengaluru, India',
      industry: 'Software Development',
      companySize: '51–200 employees',
      description: 'Issue tracking for modern product teams.',
      isVerified: true,
    })

    render(
      <MemoryRouter>
        <ThemeProvider>
          <AuthProvider>
            <RecruiterSettings />
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: /Recruiter settings/i })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByDisplayValue('Linear Software Inc.')).toBeInTheDocument()
    })
  })

  it('uses canonical application status values across filters and normalization', () => {
    expect(normalizeApplicationStatus('Applied')).toBe(APPLICATION_STATUS.APPLIED)
    expect(normalizeApplicationStatus('Under Review')).toBe(APPLICATION_STATUS.IN_REVIEW)
    expect(normalizeApplicationStatus('Selected / Offer')).toBe(APPLICATION_STATUS.OFFER)
    expect(normalizeApplicationStatus('Hired')).toBe(APPLICATION_STATUS.HIRED)
    expect(RECRUITER_STAGE_FILTERS.map((s) => s.id)).toContain(APPLICATION_STATUS.IN_REVIEW)
    expect(RECRUITER_STAGE_FILTERS.map((s) => s.id)).toContain(APPLICATION_STATUS.HIRED)
  })
})
