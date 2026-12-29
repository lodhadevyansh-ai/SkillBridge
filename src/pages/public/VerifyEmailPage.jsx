import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react'
import { Alert, Button } from '../../components/ui'
import { authService } from '../../services/authService'

export function VerifyEmailPage() {
  const { token } = useParams()
  const hasValidTokenFormat = Boolean(token && token.trim().length >= 10)
  const [status, setStatus] = useState(hasValidTokenFormat ? 'verifying' : 'error')
  const [message, setMessage] = useState(
    hasValidTokenFormat ? '' : 'Invalid or missing verification token.'
  )

  useEffect(() => {
    if (!hasValidTokenFormat) return
    let isMounted = true

    authService
      .verifyEmail(token)
      .then((res) => {
        if (!isMounted) return
        setStatus('success')
        setMessage(res?.message || 'Your email address has been verified successfully!')
      })
      .catch((err) => {
        if (!isMounted) return
        setStatus('error')
        setMessage(
          err.response?.data?.message ||
            err.message ||
            'This email verification link is invalid or has expired.'
        )
      })

    return () => {
      isMounted = false
    }
  }, [token, hasValidTokenFormat])

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Email Verification
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
          Confirming your SkillBridge email address.
        </p>
      </div>

      {status === 'verifying' && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span>Verifying your email link...</span>
        </div>
      )}

      {status === 'success' && (
        <div className="space-y-4">
          <Alert variant="success" title="Email Verified">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {message}
            </span>
          </Alert>
          <Link to="/login" className="block">
            <Button variant="primary" className="w-full justify-center">
              Continue to SkillBridge →
            </Button>
          </Link>
        </div>
      )}

      {status === 'error' && (
        <div className="space-y-4">
          <Alert variant="danger" title="Verification Failed">
            <span className="inline-flex items-center gap-1.5">
              <XCircle className="w-4 h-4 shrink-0" />
              {message}
            </span>
          </Alert>
          <Link to="/login" className="block">
            <Button variant="outline" className="w-full justify-center">
              Return to Login
            </Button>
          </Link>
        </div>
      )}
    </div>
  )
}
