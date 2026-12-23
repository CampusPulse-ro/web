import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { focusArrival } from '../components/arrival'
import { Button } from '../components/Button'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { Logo } from '../components/Logo'
import { Steps } from '../components/Steps'
import { useWindowClass } from '../design/media'
import { useAuth } from './context'
import { EmailSignIn } from './EmailSignIn'
import { ProblemMessage } from './ProblemMessage'
import { UptChoiceDialog } from './UptChoiceDialog'

/**
 * Signing in to CampusPulse, on its own screen (no navigation): "Continue with UPT" first (it
 * makes the account and links UPT in one go), then "Continue with email" (a 6-digit code; UPT can
 * be linked later). Says why the student was signed out, and why a UPT sign-in didn't finish.
 * Wide windows get the brand panel on the left.
 */
export function SignInScreen() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const {
    signInWithUpt,
    uptBusy,
    uptWaiting,
    uptOutcome,
    clearUptOutcome,
    signedOutReason,
    clearSignedOutReason,
  } = useAuth()
  const [step, setStep] = useState<'start' | 'email'>('start')
  const [direction, setDirection] = useState<1 | -1>(1)
  const uptProblem = uptOutcome?.intent === 'sign-in' ? uptOutcome.problem : null
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Back on the first step: its heading gets focus, so the change is read out.
  const [returned, setReturned] = useState(false)
  useEffect(() => {
    if (returned && step === 'start') headingRef.current?.focus()
  }, [returned, step])
  // Signed out, or sent here by a page: what was pressed is gone.
  useEffect(() => focusArrival(() => headingRef.current), [])

  const go = (next: 'start' | 'email') => {
    setDirection(next === 'email' ? 1 : -1)
    setReturned(next === 'start')
    setStep(next)
  }

  const brand = (
    <Link
      to="/"
      className="flex w-fit items-center gap-3 rounded-full text-on-surface no-underline"
    >
      <Logo size={44} />
      <span className="text-title-l">{t('app.name')}</span>
    </Link>
  )

  const start = (
    <div className="flex flex-col gap-3">
      <title>{t('pageTitle', { page: t('signIn.title') })}</title>
      <h1 ref={headingRef} tabIndex={-1} className="m-0 text-headline-m outline-none">
        {t('signIn.title')}
      </h1>
      <p className="m-0 mb-4 text-body-l text-on-surface-variant">{t('signIn.subtitle')}</p>

      {signedOutReason && (
        <Banner
          tone={signedOutReason === 'accountDeleted' ? 'success' : 'info'}
          role="status"
          dismissLabel={t('common.dismiss')}
          onDismiss={clearSignedOutReason}
        >
          {t(`signIn.reasons.${signedOutReason}`)}
        </Banner>
      )}
      {uptProblem && (
        <Banner
          tone="error"
          role="alert"
          dismissLabel={t('common.dismiss')}
          onDismiss={clearUptOutcome}
        >
          <ProblemMessage problem={uptProblem} />
        </Banner>
      )}

      <Button
        size="lg"
        icon="school"
        className="w-full"
        loading={uptBusy}
        onClick={() => void signInWithUpt()}
      >
        {t('signIn.continueWithUpt')}
      </Button>
      <p className="m-0 mb-2 text-center text-body-s text-on-surface-variant" aria-live="polite">
        {uptWaiting === 'sign-in' ? t('signIn.uptWaiting') : t('signIn.uptWhy')}
      </p>
      <Button size="lg" variant="tonal" icon="mail" className="w-full" onClick={() => go('email')}>
        {t('signIn.continueWithEmail')}
      </Button>
      <p className="m-0 text-center text-body-s text-on-surface-variant">{t('signIn.emailWhy')}</p>
    </div>
  )

  return (
    <div className={`flex min-h-dvh ${compact ? 'flex-col' : 'flex-row'}`}>
      {/* The brand side is the page's banner: everything sits in a landmark (#103). */}
      {compact ? (
        <header className="flex items-center justify-between gap-3 px-6 pt-8 pb-6">
          {brand}
          <LanguageSwitch short />
        </header>
      ) : (
        <header className="m-4 flex flex-1 flex-col justify-between gap-8 rounded-xl-inc bg-surface-container-low p-14">
          {brand}
          <div className="max-w-130">
            <p className="m-0 text-display-s">{t('signIn.tagline')}</p>
            <p className="m-0 mt-4 text-body-l text-on-surface-variant">
              {t('layout.notOfficial')}
            </p>
          </div>
        </header>
      )}
      <main className="flex flex-1 flex-col px-6 pb-10">
        {!compact && (
          <div className="flex justify-end pt-4">
            <LanguageSwitch short />
          </div>
        )}
        <div className={`flex flex-1 justify-center ${compact ? 'pt-4' : 'items-center'}`}>
          <div className="w-full max-w-100">
            <Steps step={step} direction={direction}>
              {step === 'start' ? start : <EmailSignIn onBack={() => go('start')} />}
            </Steps>
          </div>
        </div>
        {compact && (
          <p className="m-0 mt-10 text-body-s text-on-surface-variant">
            {t('layout.notOfficial')}{' '}
            <Link to="/privacy" className="cp-link">
              {t('layout.privacy')}
            </Link>
          </p>
        )}
      </main>
      <UptChoiceDialog />
    </div>
  )
}
