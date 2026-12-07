import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { LoadingIndicator } from '../components/Shape'
import { useAuth } from './context'
import { SignInScreen } from './SignInScreen'

export interface ProtectedRouteProps {
  children: ReactNode
}

/** Shows `children` to a signed-in student; otherwise the sign-in screen, on the same address. */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, status } = useAuth()

  if (isAuthenticated) return <>{children}</>
  if (isLoading) return <CheckingSession />
  if (status === 'unreachable') return <SessionUnreachable />
  return <SignInScreen />
}

/** Resuming a stored session: the loading indicator, centred. */
export function CheckingSession() {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="flex flex-col items-center gap-4" role="status">
        <LoadingIndicator />
        <span className="text-body-m text-on-surface-variant">{t('auth.checkingSession')}</span>
      </div>
    </div>
  )
}

/** A stored session that couldn't be resumed because the API didn't answer: still signed in. */
function SessionUnreachable() {
  const { t } = useTranslation()
  const { retryResume, signOut, isLoading } = useAuth()
  return (
    <div className="flex min-h-dvh items-center justify-center" role="alert">
      <EmptyState
        icon="cloudOff"
        shape="softBurst"
        headingLevel="h1"
        title={t('auth.unreachableTitle')}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button icon="refresh" onClick={retryResume} loading={isLoading}>
              {t('auth.retry')}
            </Button>
            <Button variant="text" icon="logout" onClick={() => void signOut()}>
              {t('auth.signOut')}
            </Button>
          </div>
        }
      >
        {t('auth.unreachableBody')}
      </EmptyState>
    </div>
  )
}
