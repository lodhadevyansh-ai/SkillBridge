import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Lock, CheckCircle2 } from 'lucide-react'
import { Button, Input, Alert } from '../../components/ui'
import { authService } from '../../services/authService'

export function ResetPasswordPage() {
  const { token } = useParams()
  const navigate = useNavigate()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    if (!token || token.trim().length < 10) {
      setError('Invalid or missing password reset token.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setIsLoading(true)
    try {
      await authService.resetPassword({ token, password, confirmPassword })
      setSuccess(true)
      setTimeout(() => navigate('/login', { replace: true }), 2000)
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'This password reset link is invalid or has expired.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <Link
        to="/login"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to login</span>
      </Link>

      <div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Choose a new password.
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
          Enter a strong password of at least 8 characters. All existing sessions will be signed out for security.
        </p>
      </div>

      {error && (
        <Alert variant="danger" title="Password Reset Error">
          {error}
        </Alert>
      )}

      {success ? (
        <div className="space-y-4">
          <Alert variant="success" title="Password Updated">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Your password has been reset successfully. Redirecting you to login...
            </span>
          </Alert>
          <Link to="/login" className="block">
            <Button variant="primary" className="w-full justify-center">
              Sign In Now →
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="New Password"
            type="password"
            leftIcon={Lock}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            required
          />
          <Input
            label="Confirm New Password"
            type="password"
            leftIcon={Lock}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your new password"
            required
          />

          <Button
            type="submit"
            className="w-full justify-center"
            size="lg"
            isLoading={isLoading}
          >
            Update Password →
          </Button>
        </form>
      )}
    </div>
  )
}
