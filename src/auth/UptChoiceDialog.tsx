import { useCallback, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { TokenResponse } from '../api/client'
import { offerAfterUpt } from '../campusVirtual/offer'
import { Breakable } from '../components/Breakable'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { useCodeRefusal, type SentCode } from './codeFlow'
import { useAuth } from './context'
import { startSession } from './session'
import type { UptChoice } from './types'
import { continueWithUpt, createNewAccount, reconnectCode, reconnectWithCode } from './uptAccount'

type Step =
  /** `nothingLeft`: the API said there's nothing to reconnect any more (the account was deleted,
   * or the UPT account is linked again): the student may continue with a plain UPT sign-in. */
  | { name: 'choose'; nothingLeft: boolean }
  | { name: 'code'; sent: SentCode; emailHint: string; resent: boolean }

type Busy = 'reconnect' | 'continue' | 'new' | 'code' | null

/**
 * After "Continue with UPT" found a UPT account the student unlinked from a CampusPulse account
 * (`409 upt-previously-linked`): reconnect it to that account (a code goes to its email, shown
 * masked) or make a new account. Nothing signs in, or makes an account, without the student's
 * choice. Shown wherever the sign-in card is.
 */
export function UptChoiceDialog() {
  const { t, i18n } = useTranslation()
  const { uptChoice, closeUptChoice } = useAuth()
  const refusalOf = useCodeRefusal()
  const [step, setStep] = useState<Step>({ name: 'choose', nothingLeft: false })
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [shownFor, setShownFor] = useState(uptChoice)
  // The question still open now: an answer for one that was closed meanwhile doesn't sign in.
  const openChoice = useRef<UptChoice | null>(uptChoice)
  useEffect(() => {
    openChoice.current = uptChoice
  }, [uptChoice])

  // A new question starts at the choice (state reset while rendering, React's pattern).
  if (shownFor !== uptChoice) {
    setShownFor(uptChoice)
    setStep({ name: 'choose', nothingLeft: false })
    setProblem(null)
    setBusy(null)
  }

  const onCodeBusy = useCallback((working: boolean) => setBusy(working ? 'code' : null), [])

  // Kept mounted, closed, when there is no question: closing it then puts focus back.
  const accessToken = uptChoice?.accessToken ?? ''
  const emailHint = uptChoice?.emailHint ?? ''
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : currentLanguage()

  const signIn = async (forChoice: UptChoice | null, tokens: TokenResponse) => {
    if (!forChoice || openChoice.current !== forChoice) return
    await startSession(tokens)
    closeUptChoice()
    // Signed in with UPT, as from the sign-in card: Campus Virtual is offered next.
    offerAfterUpt()
  }

  const run = (which: Exclude<Busy, 'code' | null>, action: () => Promise<void>) => {
    setProblem(null)
    setBusy(which)
    action()
      .catch((err: unknown) => setProblem(refusalOf(err).message))
      .finally(() => setBusy(null))
  }

  const nothingLeft = () => {
    setBusy(null)
    setStep({ name: 'choose', nothingLeft: true })
  }

  const sendCode = async (resent: boolean) => {
    const started = await reconnectCode(accessToken, language)
    if (started.kind === 'nothingToReconnect') return nothingLeft()
    setStep({ name: 'code', sent: started.sent, emailHint: started.emailHint || emailHint, resent })
  }

  const verify = async (code: string) => {
    const choice = uptChoice
    const verified = await reconnectWithCode(accessToken, code)
    if (verified.kind === 'nothingToReconnect') return nothingLeft()
    await signIn(choice, verified.tokens)
  }

  return (
    <Modal
      open={uptChoice !== null}
      variant="sheet"
      onClose={closeUptChoice}
      busy={busy !== null}
      title={t('signIn.reconnect.title')}
      description={
        step.name === 'choose' && !step.nothingLeft ? (
          <Trans
            t={t}
            i18nKey="signIn.reconnect.body"
            values={{ email: emailHint }}
            components={{
              email: <Breakable as="strong" className="font-semibold text-on-surface" />,
            }}
          />
        ) : undefined
      }
    >
      {step.name === 'code' ? (
        <CodeStep
          sentTo={step.emailHint}
          sent={step.sent}
          resent={step.resent}
          verify={verify}
          resend={() => sendCode(true)}
          submitLabel={t('signIn.reconnect.verify')}
          back={{
            label: t('signIn.reconnect.back'),
            onClick: () => setStep({ name: 'choose', nothingLeft: false }),
          }}
          onBusyChange={onCodeBusy}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {step.nothingLeft && (
            <Banner tone="info" role="status">
              {t('signIn.reconnect.nothingToReconnect')}
            </Banner>
          )}
          {problem && (
            <Banner tone="error" role="alert">
              {problem}
            </Banner>
          )}
          {step.nothingLeft ? (
            <Button
              data-autofocus
              icon="school"
              className="w-full"
              loading={busy === 'continue'}
              disabled={busy !== null && busy !== 'continue'}
              onClick={() => {
                const choice = uptChoice
                run('continue', async () => signIn(choice, await continueWithUpt(accessToken)))
              }}
            >
              {t('signIn.continueWithUpt')}
            </Button>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Button
                data-autofocus
                icon="link"
                className="w-full"
                loading={busy === 'reconnect'}
                disabled={busy !== null && busy !== 'reconnect'}
                onClick={() => run('reconnect', () => sendCode(false))}
              >
                {t('signIn.reconnect.reconnect', { email: emailHint })}
              </Button>
              <p className="m-0 text-center text-body-s text-on-surface-variant">
                {t('signIn.reconnect.reconnectWhy', { email: emailHint })}
              </p>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Button
              variant="tonal"
              icon="personAdd"
              className="w-full"
              loading={busy === 'new'}
              disabled={busy !== null && busy !== 'new'}
              onClick={() => {
                const choice = uptChoice
                run('new', async () => signIn(choice, await createNewAccount(accessToken)))
              }}
            >
              {t('signIn.reconnect.createNew')}
            </Button>
            <p className="m-0 text-center text-body-s text-on-surface-variant">
              {t('signIn.reconnect.createNewWhy')}
            </p>
          </div>
          <Button variant="text" onClick={closeUptChoice} disabled={busy !== null}>
            {t('signIn.reconnect.cancel')}
          </Button>
        </div>
      )}
    </Modal>
  )
}
