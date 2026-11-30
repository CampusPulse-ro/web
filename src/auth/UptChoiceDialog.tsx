import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { TokenResponse } from '../api/client'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Dialog } from '../components/Dialog'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { useCodeRefusal, type SentCode } from './codeFlow'
import { useAuth } from './context'
import { startSession } from './session'
import { createNewAccount, reconnectOrSignIn, verifyReconnectOrSignIn } from './uptAccount'

type Step =
  { name: 'choose' } | { name: 'code'; sent: SentCode; emailHint: string; resent: boolean }

/**
 * After "Continue with UPT" found a UPT account the student unlinked from a CampusPulse account
 * (`409 upt-previously-linked`): reconnect it to that account (a code goes to its email, shown
 * masked) or make a new account. Shown wherever the sign-in card is.
 */
export function UptChoiceDialog() {
  const { t, i18n } = useTranslation()
  const { uptChoice, closeUptChoice } = useAuth()
  const refusalOf = useCodeRefusal()
  const [step, setStep] = useState<Step>({ name: 'choose' })
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<'reconnect' | 'new' | null>(null)
  const [shownFor, setShownFor] = useState(uptChoice)

  // A new question starts at the choice (state reset while rendering, React's pattern).
  if (shownFor !== uptChoice) {
    setShownFor(uptChoice)
    setStep({ name: 'choose' })
    setProblem(null)
    setBusy(null)
  }

  // Kept mounted, closed, when there is no question: closing it then puts focus back.
  const accessToken = uptChoice?.accessToken ?? ''
  const emailHint = uptChoice?.emailHint ?? ''
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : currentLanguage()

  const signIn = async (tokens: TokenResponse) => {
    await startSession(tokens)
    closeUptChoice()
  }

  const run = (which: 'reconnect' | 'new', action: () => Promise<void>) => {
    setProblem(null)
    setBusy(which)
    action()
      .catch((err: unknown) => setProblem(refusalOf(err).message))
      .finally(() => setBusy(null))
  }

  const sendCode = async (resent: boolean) => {
    const next = await reconnectOrSignIn(accessToken, language)
    if (next.kind === 'signedIn') return signIn(next.tokens)
    setStep({ name: 'code', sent: next.sent, emailHint: next.emailHint || emailHint, resent })
  }

  return (
    <Dialog
      open={uptChoice !== null}
      onClose={closeUptChoice}
      busy={busy !== null}
      title={t('signIn.reconnect.title')}
      description={
        step.name === 'choose' ? (
          <Trans
            t={t}
            i18nKey="signIn.reconnect.body"
            values={{ email: emailHint }}
            components={{ email: <strong className="font-semibold break-words text-ink" /> }}
          />
        ) : undefined
      }
    >
      {step.name === 'code' ? (
        <CodeStep
          sentTo={step.emailHint}
          sent={step.sent}
          resent={step.resent}
          verify={async (code) => signIn(await verifyReconnectOrSignIn(accessToken, code))}
          resend={() => sendCode(true)}
          submitLabel={t('signIn.reconnect.verify')}
          back={{
            label: t('signIn.reconnect.back'),
            onClick: () => setStep({ name: 'choose' }),
          }}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {problem && (
            <Banner tone="error" role="alert">
              {problem}
            </Banner>
          )}
          <div className="flex flex-col gap-1.5">
            <Button
              data-autofocus
              loading={busy === 'reconnect'}
              disabled={busy === 'new'}
              onClick={() => run('reconnect', () => sendCode(false))}
            >
              {t('signIn.reconnect.reconnect', { email: emailHint })}
            </Button>
            <p className="m-0 text-center text-caption text-ink-muted">
              {t('signIn.reconnect.reconnectWhy', { email: emailHint })}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Button
              variant="secondary"
              loading={busy === 'new'}
              disabled={busy === 'reconnect'}
              onClick={() => run('new', async () => signIn(await createNewAccount(accessToken)))}
            >
              {t('signIn.reconnect.createNew')}
            </Button>
            <p className="m-0 text-center text-caption text-ink-muted">
              {t('signIn.reconnect.createNewWhy')}
            </p>
          </div>
          <Button variant="ghost" onClick={closeUptChoice} disabled={busy !== null}>
            {t('signIn.reconnect.cancel')}
          </Button>
        </div>
      )}
    </Dialog>
  )
}
