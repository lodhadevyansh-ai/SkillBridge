import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ForgotPasswordPage } from '../pages/public/ForgotPasswordPage'
import { ResetPasswordPage } from '../pages/public/ResetPasswordPage'
import { VerifyEmailPage } from '../pages/public/VerifyEmailPage'
import { ActiveSessionsSection } from '../components/settings/ActiveSessionsSection'
import { authService } from '../services/authService'
import { apiClient, clearStoredAuth, updateStoredAuthToken, getStoredAuthToken } from '../services/apiClient'

describe('Phase 1.2 — Frontend Authentication & Security UI', () => {
  beforeEach(() => {
    clearStoredAuth()
    vi.restoreAllMocks()
  })

  it('ForgotPasswordPage submits email via authService and shows confirmation', async () => {
    const spy = vi.spyOn(authService, 'forgotPassword').mockResolvedValue({
      success: true,
      message: 'If an account exists for that email address, password reset instructions have been sent.',
    })

    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>
    )

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'student@skillbridge.io' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Instructions/i }))

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith('student@skillbridge.io')
      expect(screen.getByText(/Check Your Inbox/i)).toBeInTheDocument()
    })
  })

  it('ResetPasswordPage validates password match and submits token to authService', async () => {
    const spy = vi.spyOn(authService, 'resetPassword').mockResolvedValue({
      success: true,
      message: 'Your password has been reset successfully.',
    })

    render(
      <MemoryRouter initialEntries={['/reset-password/valid_reset_token_123456']}>
        <Routes>
          <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
          <Route path="/login" element={<div>Login Destination</div>} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.change(screen.getByPlaceholderText(/At least 8 characters/i), {
      target: { value: 'NewSecurePass@123' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Re-enter your new password/i), {
      target: { value: 'MismatchPass@123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }))

    expect(await screen.findByText(/Passwords do not match/i)).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText(/Re-enter your new password/i), {
      target: { value: 'NewSecurePass@123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }))

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({
        token: 'valid_reset_token_123456',
        password: 'NewSecurePass@123',
        confirmPassword: 'NewSecurePass@123',
      })
      expect(screen.getByText(/Password Updated/i)).toBeInTheDocument()
    })
  })

  it('VerifyEmailPage verifies token on mount and displays success or error state', async () => {
    vi.spyOn(authService, 'verifyEmail').mockResolvedValue({
      success: true,
      message: 'Your email address has been verified successfully!',
    })

    render(
      <MemoryRouter initialEntries={['/verify-email/valid_verify_token_123456']}>
        <Routes>
          <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByText(/Email Verified/i)).toBeInTheDocument()
    })
  })

  it('ActiveSessionsSection lists active devices and revokes individual session after confirmation', async () => {
    vi.spyOn(authService, 'getSessions').mockResolvedValue([
      {
        id: 'sess-1',
        deviceSummary: 'Google Chrome on Windows',
        createdAt: '2026-12-28T10:00:00Z',
        lastUsedAt: '2026-12-28T12:00:00Z',
        expiresAt: '2027-01-04T10:00:00Z',
        isCurrent: true,
      },
      {
        id: 'sess-2',
        deviceSummary: 'Apple Safari on macOS',
        createdAt: '2026-12-27T09:00:00Z',
        lastUsedAt: '2026-12-27T18:00:00Z',
        expiresAt: '2027-01-03T09:00:00Z',
        isCurrent: false,
      },
    ])
    const revokeSpy = vi.spyOn(authService, 'revokeSession').mockResolvedValue({ success: true })

    render(<ActiveSessionsSection />)

    expect(await screen.findByText('Google Chrome on Windows')).toBeInTheDocument()
    expect(screen.getByText('Apple Safari on macOS')).toBeInTheDocument()

    const revokeButtons = screen.getAllByRole('button', { name: /^Revoke$/i })
    fireEvent.click(revokeButtons[1])

    const confirmBtn = await screen.findByRole('button', { name: /Confirm Revoke/i })
    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(revokeSpy).toHaveBeenCalledWith('sess-2')
      expect(screen.queryByText('Apple Safari on macOS')).not.toBeInTheDocument()
    })
  })

  it('updateStoredAuthToken preserves sessionStorage when rememberMe was false and localStorage when true', () => {
    sessionStorage.setItem('skillbridge_token', 'old_session_jwt')
    updateStoredAuthToken('new_session_jwt')
    expect(sessionStorage.getItem('skillbridge_token')).toBe('new_session_jwt')
    expect(localStorage.getItem('skillbridge_token')).toBeNull()
    expect(getStoredAuthToken()).toBe('new_session_jwt')

    clearStoredAuth()
    localStorage.setItem('skillbridge_token', 'old_local_jwt')
    updateStoredAuthToken('new_local_jwt')
    expect(localStorage.getItem('skillbridge_token')).toBe('new_local_jwt')
    expect(sessionStorage.getItem('skillbridge_token')).toBeNull()
  })

  it('profileService.uploadResume posts real FormData containing binary File', async () => {
    const actualProfileModule = await vi.importActual('../services/profileService')
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: { success: true, data: { id: 'res-1', name: 'my_cv.pdf', publicId: 'resumes/u1/my_cv.pdf' } },
    })

    const file = new File(['%PDF-1.4\n%%EOF'], 'my_cv.pdf', { type: 'application/pdf' })
    const res = await actualProfileModule.profileService.uploadResume(file, { isDefault: true })

    expect(res.id).toBe('res-1')
    expect(postSpy).toHaveBeenCalledTimes(1)
    const [url, payload] = postSpy.mock.calls[0]
    expect(url).toBe('/student/resumes')
    expect(payload).toBeInstanceOf(FormData)
    expect(payload.get('resume')).toBeInstanceOf(File)
    expect(payload.get('isDefault')).toBe('true')
  })
})
