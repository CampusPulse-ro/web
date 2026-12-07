import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router-dom'
import { ApiError, type CampusVirtualStatus, type ProblemDetails } from '../api/client'
import { connectCampusVirtual } from '../api/useCampusVirtual'
import { isUnreachable, ProtectedRoute, useAuth } from '../auth'
import { capturedRedirect, forgetToken, type Captured } from '../campusVirtual/callback'
import { useCampusVirtualConnect } from '../campusVirtual/connectContext'
import { logoutUrl } from '../campusVirtual/launch'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import type { IconName } from '../components/Icon'
import { LoadingIndicator } from '../components/Shape'
import { useSnackbar } from '../components/snackbarContext'
import { buttonClasses } from '../components/styles'
import { useDateTimeFormat } from '../i18n/format'

/**
 * `/campus-virtual/callback`: where the browser opens Campus Virtual's answer to a connect
 * (CampusPulse-ro/web#83). `main.tsx` has already taken it out of the address and checked it
 * (`campusVirtual/callback.ts`); this page sends the token to the API at once, then takes the
 * student back where they started, with a confirmation. When something is refused, it says what
 * happened and offers the way forward. Signed out (the session ended meanwhile), the sign-in
 * screen shows first, and the token waits in memory.
 */
export function CampusVirtualCallbackPage() {
  return (
    <ProtectedRoute>
      <Callback />
    </ProtectedRoute>
  )
}

/** Why the connect didn't happen, each with its own message and way forward. */
type Problem =
  | 'needs-upt'
  | 'wrong-account'
  | 'token-invalid'
  | 'malformed'
  | 'site-mismatch'
  | 'no-attempt'
  | 'unavailable'
  | 'moodle-error'
  | 'unreachable'
  | 'not-configured'
  | 'rate-limited'
  | 'unknown'

/** Problems a second try with the same token can get past (it's still valid on Campus Virtual). */
const retryable: ReadonlySet<Problem> = new Set<Problem>([
  'unavailable',
  'moodle-error',
  'unreachable',
  'unknown',
])

function problemOf(err: unknown): Problem {
  if (err instanceof ApiError) {
    switch (err.type) {
      case 'campus-virtual-needs-upt':
        return 'needs-upt'
      case 'campus-virtual-wrong-account':
        return 'wrong-account'
      case 'campus-virtual-token-invalid':
        return 'token-invalid'
      case 'campus-virtual-unavailable':
        return 'unavailable'
      case 'campus-virtual-error':
        return 'moodle-error'
      case 'campus-virtual-not-configured':
        return 'not-configured'
    }
    return err.status === 429 ? 'rate-limited' : 'unknown'
  }
  return isUnreachable(err) ? 'unreachable' : 'unknown'
}

/** One request per token, also when React runs the effect twice (development). */
let sending: { token: string; request: Promise<CampusVirtualStatus> } | null = null

function send(token: string): Promise<CampusVirtualStatus> {
  if (sending?.token !== token) {
    const request = connectCampusVirtual(token).finally(() => {
      if (sending?.request === request) sending = null
    })
    sending = { token, request }
  }
  return sending.request
}

interface Failure {
  problem: Problem
  /** Campus Virtual's own words, for `moodle-error`. */
  detail: string | null
  /** For `rate-limited`. */
  retryAt: number | null
}

function Callback() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const snack = useSnackbar()
  const { status, retryResume } = useAuth()
  // The same answer on every render (until the token is sent).
  const [captured] = useState<Captured>(capturedRedirect)
  const [failure, setFailure] = useState<Failure | null>(
    captured.kind === 'refused' ? { problem: captured.reason, detail: null, retryAt: null } : null,
  )
  // Bumped by "Try again" with the same token.
  const [tries, setTries] = useState(0)

  useEffect(() => {
    if (captured.kind !== 'token' || status !== 'signedIn') return
    let current = true
    send(captured.token).then(
      (connected) => {
        if (!current) return
        forgetToken()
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
        if (!retryable.has(problem)) forgetToken()
        setFailure({
          problem,
          detail:
            err instanceof ApiError ? ((err.body as ProblemDetails | null)?.detail ?? null) : null,
          retryAt: err instanceof ApiError ? err.retryAt : null,
        })
      },
    )
    return () => {
      current = false
    }
  }, [captured, status, tries, navigate, snack, t])

  if (captured.kind === 'nothing' || captured.kind === 'used') {
    return <Navigate to="/profile" replace />
  }

  const returnTo = captured.returnTo ?? '/profile'
  // The session can't be resumed (the API doesn't answer): the token waits for it.
  const shown: Failure | null =
    failure ??
    (status === 'unreachable' ? { problem: 'unreachable', detail: null, retryAt: null } : null)

  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <title>{t('pageTitle', { page: t('campusVirtual.name') })}</title>
      {shown ? (
        <ProblemView
          failure={shown}
          returnTo={returnTo}
          retry={() => {
            setFailure(null)
            if (status === 'unreachable') retryResume()
            else setTries((value) => value + 1)
          }}
          canRetry={captured.kind === 'token' && retryable.has(shown.problem)}
        />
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

const looks: Record<Problem, IconName> = {
  'needs-upt': 'school',
  'wrong-account': 'person',
  'token-invalid': 'linkOff',
  malformed: 'linkOff',
  'site-mismatch': 'linkOff',
  'no-attempt': 'linkOff',
  unavailable: 'cloudOff',
  'moodle-error': 'error',
  unreachable: 'cloudOff',
  'not-configured': 'cloudOff',
  'rate-limited': 'history',
  unknown: 'error',
}

/** What went wrong, and the buttons that lead on from it. */
function ProblemView({
  failure,
  returnTo,
  retry,
  canRetry,
}: {
  failure: Failure
  returnTo: string
  retry: () => void
  canRetry: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const format = useDateTimeFormat()
  const { user, linkUpt, uptBusy } = useAuth()
  const { connect, leaving } = useCampusVirtualConnect()
  const { problem } = failure
  const uptEmail = user?.identities.find((item) => item.provider === 'upt-microsoft')?.email ?? null

  const leave = (to: string) => {
    forgetToken()
    navigate(to, { replace: true })
  }
  const connectAgain = (
    <Button icon="refresh" loading={leaving} onClick={() => connect('again', returnTo)}>
      {t('campusVirtual.callback.connectAgain')}
    </Button>
  )
  const back = (
    <Button variant="text" onClick={() => leave(returnTo)}>
      {t('campusVirtual.callback.back')}
    </Button>
  )

  let body: ReactNode = t(`campusVirtual.callback.problems.${problem}.body`)
  let actions: ReactNode
  switch (problem) {
    case 'needs-upt':
      actions = (
        <Button
          icon="school"
          loading={uptBusy}
          onClick={() => {
            // The Microsoft window opens from this click; Profile shows how linking went, and
            // then offers Campus Virtual again.
            void linkUpt()
            leave('/profile')
          }}
        >
          {t('campusVirtual.callback.linkUpt')}
        </Button>
      )
      break
    case 'wrong-account':
      body = uptEmail
        ? t('campusVirtual.callback.problems.wrong-account.bodyEmail', { email: uptEmail })
        : body
      actions = (
        <>
          <a
            href={logoutUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses('tonal')}
          >
            {t('campusVirtual.callback.signOutOfCampusVirtual')}
          </a>
          {connectAgain}
        </>
      )
      break
    case 'token-invalid':
    case 'malformed':
    case 'site-mismatch':
    case 'no-attempt':
      actions = connectAgain
      break
    case 'rate-limited':
      body = failure.retryAt
        ? t('problems.rateLimitedUntil', { time: format.time(failure.retryAt) })
        : body
      break
    case 'not-configured':
      break
    default:
      actions = canRetry ? (
        <Button icon="refresh" onClick={retry}>
          {t('campusVirtual.callback.tryAgain')}
        </Button>
      ) : (
        connectAgain
      )
  }

  return (
    <div role="alert">
      <EmptyState
        icon={looks[problem]}
        shape="softBurst"
        headingLevel="h1"
        title={t(`campusVirtual.callback.problems.${problem}.title`)}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {actions}
            {back}
          </div>
        }
      >
        <p className="m-0">{body}</p>
        {problem === 'moodle-error' && failure.detail && (
          <p className="m-0 mt-2 text-body-s break-words opacity-80">{failure.detail}</p>
        )}
      </EmptyState>
    </div>
  )
}
