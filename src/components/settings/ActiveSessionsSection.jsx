import { useState, useEffect, useCallback } from 'react'
import { Laptop, ShieldAlert, LogOut, RefreshCw, Clock } from 'lucide-react'
import { Alert, Badge, Button, Card, CardHeader, Modal, Skeleton, EmptyState } from '../ui'
import { authService } from '../../services/authService'

function formatSessionTimestamp(isoString) {
  if (!isoString) return 'Unknown'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function ActiveSessionsSection() {
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [successMessage, setSuccessMessage] = useState(null)
  const [revokingId, setRevokingId] = useState(null)
  const [revokingAll, setRevokingAll] = useState(false)
  const [confirmTarget, setConfirmTarget] = useState(null) // { type: 'single', session } | { type: 'all_other' }

  const loadSessions = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await authService.getSessions()
      setSessions(Array.isArray(list) ? list : [])
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to load active sessions.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let ignore = false
    authService
      .getSessions()
      .then((list) => {
        if (!ignore) {
          setSessions(Array.isArray(list) ? list : [])
          setError(null)
        }
      })
      .catch((err) => {
        if (!ignore) {
          setError(err.response?.data?.message || err.message || 'Unable to load active sessions.')
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [])

  const handleConfirmRevoke = async () => {
    if (!confirmTarget) return
    setError(null)
    setSuccessMessage(null)

    if (confirmTarget.type === 'single') {
      const targetId = confirmTarget.session.id
      setRevokingId(targetId)
      try {
        await authService.revokeSession(targetId)
        setSessions((prev) => prev.filter((s) => s.id !== targetId))
        setSuccessMessage('Session revoked successfully.')
      } catch (err) {
        setError(err.response?.data?.message || err.message || 'Failed to revoke session.')
      } finally {
        setRevokingId(null)
        setConfirmTarget(null)
      }
      return
    }

    if (confirmTarget.type === 'all_other') {
      setRevokingAll(true)
      try {
        const res = await authService.revokeOtherSessions()
        setSuccessMessage(res?.message || 'All other sessions have been revoked.')
        await loadSessions()
      } catch (err) {
        setError(err.response?.data?.message || err.message || 'Failed to revoke other sessions.')
      } finally {
        setRevokingAll(false)
        setConfirmTarget(null)
      }
    }
  }

  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length

  return (
    <Card>
      <CardHeader
        title="Active Sessions & Devices"
        subtitle="Review devices currently signed in to your SkillBridge account and revoke unrecognized sessions."
        action={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={loadSessions}
              disabled={loading}
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Refresh
            </Button>
            {otherSessionsCount > 0 && (
              <Button
                variant="danger"
                size="sm"
                type="button"
                onClick={() => setConfirmTarget({ type: 'all_other' })}
                isLoading={revokingAll}
              >
                <LogOut className="w-3.5 h-3.5 mr-1.5" />
                Revoke Other Sessions
              </Button>
            )}
          </div>
        }
      />

      <div className="space-y-4 pt-3">
        {successMessage && (
          <Alert variant="success" title="Sessions Updated">
            {successMessage}
          </Alert>
        )}

        {error && (
          <Alert variant="danger" title="Session Management Error">
            {error}
          </Alert>
        )}

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : sessions.length === 0 ? (
          <EmptyState
            icon={Laptop}
            title="No active refresh sessions"
            description="Active device sessions will appear here after signing in."
          />
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                    <Laptop className="w-4 h-4" />
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {session.deviceSummary || 'Web Browser'}
                      </span>
                      {session.isCurrent && (
                        <Badge variant="success" className="text-[10px]">
                          Current Session
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Started: {formatSessionTimestamp(session.createdAt)}
                      </span>
                      <span>Last active: {formatSessionTimestamp(session.lastUsedAt)}</span>
                      <span>Expires: {formatSessionTimestamp(session.expiresAt)}</span>
                    </div>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setConfirmTarget({ type: 'single', session })}
                  isLoading={revokingId === session.id}
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title={
          confirmTarget?.type === 'all_other'
            ? 'Revoke all other sessions?'
            : 'Revoke this session?'
        }
      >
        <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-xs">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {confirmTarget?.type === 'all_other'
                ? 'Every other signed-in device will be immediately logged out and required to sign in again.'
                : `The session on "${confirmTarget?.session?.deviceSummary || 'this device'}" will be permanently revoked.`}
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setConfirmTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              type="button"
              onClick={handleConfirmRevoke}
              isLoading={Boolean(revokingId) || revokingAll}
            >
              Confirm Revoke
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  )
}
