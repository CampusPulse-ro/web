import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { useSendEmailCode, useVerifyEmailCode } from '../api/useEmailSignIn'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { IconButton } from '../components/IconButton'
import { Steps } from '../components/Steps'
import { TextField } from '../components/TextField'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { looksLikeEmail, sentCodeOf, useCodeRefusal, type Refusal, type SentCode } from './codeFlow'

type Step = { name: 'email' } | { name: 'code'; email: string; sent: SentCode; resent: boolean }

/**
 * "Continue with email": the address, then the 6-digit code from the email (`CodeStep`), each a
 * step of the sign-in screen with a way back. Signing in creates the account the first time.
 */
export function EmailSignIn({ onBack }: { onBack: () => void }) {
  const { t, i18n } = useTranslation()
  const refusalOf = useCodeRefusal()
  const send = useSendEmailCode()
  const verify = useVerifyEmailCode()

  const [step, setStep] = useState<Step>({ name: 'email' })
  const [direction, setDirection] = useState<1 | -1>(1)
  // A code is being checked or sent: no way back until it's done.
  const [codeBusy, setCodeBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  // The address was an account's before it changed its email: where that account signs in now.
  const [moved, setMoved] = useState<string | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  // Back from the code step (or on opening), the email field has focus.
  useEffect(() => {
    if (step.name === 'email') emailRef.current?.focus()
  }, [step.name])

  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : currentLanguage()

  const sendCode = async (address: string, resend: boolean) => {
    const sent = await send.mutateAsync({ email: address, language })
    setDirection(1)
    setStep({ name: 'code', email: address, sent: sentCodeOf(sent), resent: resend })
  }
  const backToEmail = () => {
    setDirection(-1)
    setStep({ name: 'email' })
  }

  const submitEmail = (event: FormEvent) => {
    event.preventDefault()
    const address = email.trim()
    if (!looksLikeEmail(address)) {
      setRefusal({
        field: 'email',
        message: address
          ? t('signIn.email.errors.invalidEmail')
          : t('signIn.email.errors.emailRequired'),
      })
      emailRef.current?.focus()
      return
    }
    setRefusal(null)
    setMoved(null)
    sendCode(address, false).catch((err: unknown) => setRefusal(refusalOf(err)))
  }

  const back = (label: string, onClick: () => void, disabled = false) => (
    <IconButton
      icon="arrowBack"
      label={label}
      className="-ml-2"
      onClick={onClick}
      disabled={disabled}
    />
  )

  return (
    <Steps step={step.name} direction={direction}>
      {step.name === 'code' ? (
        <div className="flex flex-col gap-3">
          {back(t('signIn.email.differentEmail'), backToEmail, codeBusy)}
          <h1 className="m-0 text-headline-m">{t('signIn.email.codeTitle')}</h1>
          <CodeStep
            sentTo={step.email}
            sent={step.sent}
            resent={step.resent}
            verify={async (code) => {
              try {
                await verify.mutateAsync({ email: step.email, code })
              } catch (err) {
                // The code was right, but this address is no longer the account's: type the new one.
                if (err instanceof ApiError && err.type === 'account-uses-another-email') {
                  setMoved(refusalOf(err).message)
                  setEmail('')
                  backToEmail()
                  return
                }
                throw err
              }
            }}
            resend={() => sendCode(step.email, true)}
            submitLabel={t('signIn.email.verify')}
            onBusyChange={setCodeBusy}
          />
        </div>
      ) : (
        <form onSubmit={submitEmail} noValidate className="flex flex-col gap-3">
          {back(t('signIn.back'), onBack)}
          <h1 className="m-0 text-headline-m">{t('signIn.email.title')}</h1>
          <p className="m-0 text-body-l text-on-surface-variant">{t('signIn.email.body')}</p>
          {moved && (
            <Banner tone="info" role="status">
              {moved}
            </Banner>
          )}
          {refusal && refusal.field !== 'email' && (
            <Banner tone="error" role="alert">
              {refusal.message}
            </Banner>
          )}
          <TextField
            ref={emailRef}
            className="mt-2"
            label={t('signIn.email.label')}
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            placeholder={t('signIn.email.placeholder')}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              if (refusal?.field === 'email') setRefusal(null)
            }}
            error={refusal?.field === 'email' ? refusal.message : undefined}
          />
          <Button type="submit" size="lg" className="mt-2 w-full" loading={send.isPending}>
            {t('signIn.email.send')}
          </Button>
        </form>
      )}
    </Steps>
  )
}
