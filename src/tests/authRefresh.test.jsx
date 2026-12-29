import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

// Unmock apiClient so we exercise the REAL Axios request/response refresh interceptor
vi.unmock('../services/apiClient')

import { apiClient, refreshClient, getStoredAuthToken, clearStoredAuth } from '../services/apiClient'
import { ProtectedRoute } from '../routes/ProtectedRoute'
import { AuthContext } from '../context/authContextInstance'
import { AuthProvider } from '../context/AuthContext'
import { useAuth } from '../hooks/useAuth'
import { authService } from '../services/authService'
import { LoginPage } from '../pages/public/LoginPage'
import { RegisterPage } from '../pages/public/RegisterPage'

describe('Phase 1.5 — Frontend Auth Refresh Interceptor & ProtectedRoute Integration', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    document.cookie = 'skillbridge_csrf=test_csrf_token_123; path=/'
    vi.restoreAllMocks()
  })

  afterEach(() => {
    clearStoredAuth()
    vi.restoreAllMocks()
  })

  it('silently refreshes expired access token on 401 and retries the original request', async () => {
    localStorage.setItem('skillbridge_token', 'expired_access_token')
    localStorage.setItem('skillbridge_user', JSON.stringify({ id: 'u1', role: 'student' }))

    let profileCalls = 0
    const mockAdapter = vi.fn(async (config) => {
      if (config.url?.includes('/auth/refresh')) {
        return {
          data: { success: true, token: 'fresh_access_token_xyz' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }

      if (config.url?.includes('/student/profile')) {
        profileCalls += 1
        if (profileCalls === 1) {
          const err = new Error('Unauthorized')
          err.config = config
          err.response = {
            status: 401,
            data: { success: false, code: 'TOKEN_EXPIRED', message: 'Access token expired' },
          }
          throw err
        }
        return {
          data: { success: true, data: { fullName: 'Aarav Student' } },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }

      return { data: { success: true }, status: 200, statusText: 'OK', headers: {}, config }
    })

    const origClientAdapter = apiClient.defaults.adapter
    const origRefreshAdapter = refreshClient.defaults.adapter
    apiClient.defaults.adapter = mockAdapter
    refreshClient.defaults.adapter = mockAdapter

    try {
      const response = await apiClient.get('/student/profile')
      expect(response.status).toBe(200)
      expect(response.data.data.fullName).toBe('Aarav Student')
      expect(profileCalls).toBe(2)
      expect(getStoredAuthToken()).toBe('fresh_access_token_xyz')
    } finally {
      apiClient.defaults.adapter = origClientAdapter
      refreshClient.defaults.adapter = origRefreshAdapter
    }
  })

  it('queues concurrent 401 requests so only ONE /auth/refresh call is executed', async () => {
    localStorage.setItem('skillbridge_token', 'expired_token_concurrent')

    let refreshCallCount = 0
    const attempts = {}

    const mockAdapter = vi.fn(async (config) => {
      if (config.url?.includes('/auth/refresh')) {
        refreshCallCount += 1
        await new Promise((r) => setTimeout(r, 25))
        return {
          data: { success: true, token: 'shared_new_token_999' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }

      attempts[config.url] = (attempts[config.url] || 0) + 1
      if (attempts[config.url] === 1) {
        const err = new Error('Unauthorized')
        err.config = config
        err.response = { status: 401, data: { success: false, code: 'TOKEN_EXPIRED' } }
        throw err
      }

      return {
        data: { success: true, url: config.url, authHeader: config.headers?.Authorization },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    })

    const origClientAdapter = apiClient.defaults.adapter
    const origRefreshAdapter = refreshClient.defaults.adapter
    apiClient.defaults.adapter = mockAdapter
    refreshClient.defaults.adapter = mockAdapter

    try {
      const [r1, r2, r3] = await Promise.all([
        apiClient.get('/student/dashboard'),
        apiClient.get('/student/profile'),
        apiClient.get('/notifications'),
      ])

      expect(refreshCallCount).toBe(1)
      expect(r1.status).toBe(200)
      expect(r2.status).toBe(200)
      expect(r3.status).toBe(200)
      expect(r1.data.authHeader).toBe('Bearer shared_new_token_999')
    } finally {
      apiClient.defaults.adapter = origClientAdapter
      refreshClient.defaults.adapter = origRefreshAdapter
    }
  })

  it('clears auth state, emits unauthorized event, and prevents infinite retry loops when refresh fails', async () => {
    localStorage.setItem('skillbridge_token', 'stale_token')
    sessionStorage.setItem('skillbridge_user', JSON.stringify({ id: 'u2', role: 'student' }))

    const unauthorizedSpy = vi.fn()
    window.addEventListener('skillbridge:unauthorized', unauthorizedSpy)

    let callCount = 0
    const mockAdapter = vi.fn(async (config) => {
      callCount += 1
      const err = new Error('Unauthorized')
      err.config = config
      err.response = {
        status: 401,
        data: { success: false, code: 'REFRESH_TOKEN_EXPIRED', message: 'Session expired' },
      }
      throw err
    })

    const origClientAdapter = apiClient.defaults.adapter
    const origRefreshAdapter = refreshClient.defaults.adapter
    apiClient.defaults.adapter = mockAdapter
    refreshClient.defaults.adapter = mockAdapter

    try {
      await expect(apiClient.get('/student/dashboard')).rejects.toThrow()
      expect(callCount).toBeLessThanOrEqual(2) // Original request + 1 refresh attempt, never infinite
      expect(getStoredAuthToken()).toBeNull()
      expect(localStorage.getItem('skillbridge_user')).toBeNull()
      expect(sessionStorage.getItem('skillbridge_user')).toBeNull()
      expect(unauthorizedSpy).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('skillbridge:unauthorized', unauthorizedSpy)
      apiClient.defaults.adapter = origClientAdapter
      refreshClient.defaults.adapter = origRefreshAdapter
    }
  })

  it('enforces ProtectedRoute redirects for unauthenticated and cross-role access', async () => {
    const renderWithAuth = (authValue, initialEntry) =>
      render(
        <AuthContext.Provider value={authValue}>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route path="/login" element={<div>Login Page</div>} />
              <Route
                path="/student/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['student']}>
                    <div>Student Workspace</div>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/recruiter/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['recruiter']}>
                    <div>Recruiter Workspace</div>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <div>Admin Workspace</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      )

    // 1. Unauthenticated -> /login
    const unauth = renderWithAuth(
      { user: null, isAuthenticated: false, loading: false },
      '/student/dashboard'
    )
    expect(screen.getByText('Login Page')).toBeInTheDocument()
    unauth.unmount()

    // 2. Student accessing recruiter route -> redirected to /student/dashboard
    const studentCross = renderWithAuth(
      { user: { id: 's1', role: 'student' }, isAuthenticated: true, loading: false },
      '/recruiter/dashboard'
    )
    await waitFor(() => expect(screen.getByText('Student Workspace')).toBeInTheDocument())
    studentCross.unmount()

    // 3. Recruiter accessing student route -> redirected to /recruiter/dashboard
    const recruiterCross = renderWithAuth(
      { user: { id: 'r1', role: 'recruiter' }, isAuthenticated: true, loading: false },
      '/student/dashboard'
    )
    await waitFor(() => expect(screen.getByText('Recruiter Workspace')).toBeInTheDocument())
    recruiterCross.unmount()

    // 4. Admin accessing admin route -> granted
    const adminOk = renderWithAuth(
      { user: { id: 'a1', role: 'admin' }, isAuthenticated: true, loading: false },
      '/admin/dashboard'
    )
    await waitFor(() => expect(screen.getByText('Admin Workspace')).toBeInTheDocument())
    adminOk.unmount()
  })

  it('exercises AuthProvider login (rememberMe true/false), register, logout, deleteAccount, and unauthorized sync', async () => {
    vi.spyOn(authService, 'login').mockResolvedValue({
      success: true,
      token: 'tok_login_1',
      user: { id: 'u_10', fullName: 'Aarav', role: 'student' },
    })
    vi.spyOn(authService, 'register').mockResolvedValue({
      success: true,
      token: 'tok_reg_1',
      user: { id: 'u_11', fullName: 'Elena', role: 'recruiter' },
    })
    vi.spyOn(authService, 'logout').mockResolvedValue({ success: true })
    vi.spyOn(authService, 'deleteAccount').mockResolvedValue({ success: true, message: 'Deleted' })

    function AuthHarness() {
      const { user, login, register, logout, deleteAccount } = useAuth()
      return (
        <div>
          <span data-testid="auth-user">{user ? `${user.fullName}:${user.role}` : 'none'}</span>
          <button onClick={() => login({ email: 'a@b.com', password: 'pw' }, true)}>DoLoginPersist</button>
          <button onClick={() => login({ email: 'a@b.com', password: 'pw' }, false)}>DoLoginSession</button>
          <button onClick={() => register({ email: 'e@b.com', password: 'pw', role: 'recruiter' })}>DoRegister</button>
          <button onClick={() => logout()}>DoLogout</button>
          <button onClick={() => deleteAccount({ password: 'pw', confirmation: 'DELETE' })}>DoDelete</button>
        </div>
      )
    }

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>
    )

    expect(screen.getByTestId('auth-user')).toHaveTextContent('none')

    // Login with rememberMe=true -> localStorage
    fireEvent.click(screen.getByText('DoLoginPersist'))
    await waitFor(() => expect(screen.getByTestId('auth-user')).toHaveTextContent('Aarav:student'))
    expect(localStorage.getItem('skillbridge_token')).toBe('tok_login_1')

    // Logout clears state
    fireEvent.click(screen.getByText('DoLogout'))
    await waitFor(() => expect(screen.getByTestId('auth-user')).toHaveTextContent('none'))
    expect(localStorage.getItem('skillbridge_token')).toBeNull()

    // Login with rememberMe=false -> sessionStorage
    fireEvent.click(screen.getByText('DoLoginSession'))
    await waitFor(() => expect(screen.getByTestId('auth-user')).toHaveTextContent('Aarav:student'))
    expect(sessionStorage.getItem('skillbridge_token')).toBe('tok_login_1')

    // Unauthorized custom event clears user state
    act(() => {
      window.dispatchEvent(new CustomEvent('skillbridge:unauthorized'))
    })
    await waitFor(() => expect(screen.getByTestId('auth-user')).toHaveTextContent('none'))

    // Register & deleteAccount
    fireEvent.click(screen.getByText('DoRegister'))
    await waitFor(() => expect(screen.getByTestId('auth-user')).toHaveTextContent('Elena:recruiter'))
    fireEvent.click(screen.getByText('DoDelete'))
    await waitFor(() => expect(screen.getByTestId('auth-user')).toHaveTextContent('none'))
  })

  it('submits LoginPage and RegisterPage flows and displays backend error messages cleanly', async () => {
    const mockLogin = vi
      .fn()
      .mockResolvedValueOnce({ success: false, message: 'Invalid email or password' })
      .mockResolvedValueOnce({ success: true, user: { id: 'u1', role: 'student' } })
    const mockRegister = vi.fn().mockResolvedValue({ success: true, user: { id: 'u2', role: 'student' } })

    const { container: loginContainer, unmount } = render(
      <AuthContext.Provider value={{ user: null, isAuthenticated: false, loading: false, login: mockLogin, register: mockRegister }}>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/student/dashboard" element={<div>Student Home</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    )

    fireEvent.change(loginContainer.querySelector('input[type="email"]'), {
      target: { value: 'student@uni.edu' },
    })
    fireEvent.change(loginContainer.querySelector('input[type="password"]'), {
      target: { value: 'Secret123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /sign in|log in/i }))

    await waitFor(() => {
      expect(screen.getByText(/invalid email or password/i)).toBeInTheDocument()
    })

    // Second submit succeeds and navigates to /student/dashboard
    fireEvent.click(screen.getByRole('button', { name: /sign in|log in/i }))
    await waitFor(() => {
      expect(screen.getByText('Student Home')).toBeInTheDocument()
    })
    unmount()

    // RegisterPage student submit flow
    const { container: regContainer } = render(
      <AuthContext.Provider value={{ user: null, isAuthenticated: false, loading: false, login: mockLogin, register: mockRegister }}>
        <MemoryRouter initialEntries={['/register']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/student/dashboard" element={<div>Student Home</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    )

    const textInputs = regContainer.querySelectorAll('input[type="text"]')
    fireEvent.change(textInputs[0], { target: { value: 'Aarav Sharma' } })
    fireEvent.change(regContainer.querySelector('input[type="email"]'), {
      target: { value: 'aarav.new@uni.edu' },
    })
    const pwdInputs = regContainer.querySelectorAll('input[type="password"]')
    fireEvent.change(pwdInputs[0], { target: { value: 'StrongPass123!' } })
    fireEvent.change(pwdInputs[1], { target: { value: 'StrongPass123!' } })
    const termsCheckbox = screen.getByRole('checkbox')
    fireEvent.click(termsCheckbox)
    fireEvent.click(regContainer.querySelector('button[type="submit"]'))

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1)
    })
  })
})
