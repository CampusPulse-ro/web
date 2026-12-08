import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router-dom'
import { ProtectedRoute, useAuth } from '../auth'
import { capturedRedirect, forgetToken, type Captured } from '../campusVirtual/callback'
import {
  clearConnectProblem,
  problemOf,
  reportConnectProblem,
  retryable,
  sendToken,
} from '../campusVirtual/connectProblem'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { LoadingIndicator } from '../components/Shape'
import { useSnackbar } from '../components/snackbarContext'

/**
 * `/campus-virtual/callback`: where the browser opens Campus Virtual's answer to a connect
 * (CampusPulse-ro/web#83). `main.tsx` has already taken it out of the address and checked it
 * (`campusVirtual/callback.ts`); this page sends the token to the API at once, then takes the
 * student back where they started, with a confirmation. A refusal doesn't keep them here (they
 * may have just signed in, #133): Profile says what happened and offers the way forward
 * (`connectProblem.ts`). Signed out (the session ended meanwhile), the sign-in screen shows
 * first, and the token waits in memory; while the API can't be reached, this page waits with it.
 */
export function CampusVirtualCallbackPage() {
  return (
    <ProtectedRoute>
      <Callback />
    </ProtectedRoute>
  )
}

function Callback() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const snack = useSnackbar()
  const { status, retryResume } = useAuth()
  // The same answer on every render (until the token is sent).
  const [captured] = useState<Captured>(capturedRedirect)

  useEffect(() => {
    if (captured.kind === 'refused') {
      // Profile shows it, in the app (the sign-in, if there was one, stands).
      reportConnectProblem({
        problem: captured.reason,
        detail: null,
        retryAt: null,
        returnTo: captured.returnTo ?? '/today',
      })
      navigate('/profile', { replace: true })
      return
    }
    if (captured.kind !== 'token' || status !== 'signedIn') return
    let current = true
    sendToken(captured.token).then(
      (connected) => {
        if (!current) return
        forgetToken()
        clearConnectProblem()
        snack(
          connected.moodleUser
            ? t('campusVirtual.callback.connectedAs', { name: connected.moodleUser.fullName })
            : t('campusVirtual.callback.connected'),
        )
        navigate(captured.returnTo, { replace: true })
      },
      (err: unknown) => {
        if (!current) return
        const problem = problemOf(err)
        // The token stays in memory while a second try could still use it (Profile's Try again).
        if (!retryable.has(problem.problem)) forgetToken()
        reportConnectProblem({ ...problem, returnTo: captured.returnTo })
        navigate('/profile', { replace: true })
      },
    )
    return () => {
      current = false
    }
  }, [captured, status, navigate, snack, t])

  if (captured.kind === 'nothing' || captured.kind === 'used') {
    return <Navigate to="/profile" replace />
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <title>{t('pageTitle', { page: t('campusVirtual.name') })}</title>
      {status === 'unreachable' ? (
        // The session can't be resumed (the API doesn't answer): the token waits for it.
        <div role="alert">
          <EmptyState
            icon="cloudOff"
            shape="softBurst"
            headingLevel="h1"
            title={t('campusVirtual.callback.problems.unreachable.title')}
            action={
              <Button icon="refresh" onClick={retryResume}>
                {t('campusVirtual.callback.tryAgain')}
              </Button>
            }
          >
            <p className="m-0">{t('campusVirtual.callback.problems.unreachable.body')}</p>
          </EmptyState>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4" role="status">
          <LoadingIndicator />
          <span className="text-body-m text-on-surface-variant">
            {t('campusVirtual.callback.connecting')}
          </span>
        </div>
      )}
    </main>
  )
}
