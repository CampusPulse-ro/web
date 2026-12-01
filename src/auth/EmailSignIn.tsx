import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { useSendEmailCode, useVerifyEmailCode } from '../api/useEmailSignIn'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { looksLikeEmail, sentCodeOf, useCodeRefusal, type Refusal, type SentCode } from './codeFlow'

type Step = { name: 'email' } | { name: 'code'; email: string; sent: SentCode; resent: boolean }

/**
 * "Or use your email": the address, then the 6-digit code from the email (`CodeStep`). Signing
 * in creates the account the first time.
 */
export function EmailSignIn() {
  const { t, i18n } = useTranslation()
  const refusalOf = useCodeRefusal()
  const send = useSendEmailCode()
  const verify = useVerifyEmailCode()

  const [step, setStep] = useState<Step>({ name: 'email' })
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
    setStep({ name: 'code', email: address, sent: sentCodeOf(sent), resent: resend })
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

  if (step.name === 'code') {
    return (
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
              setStep({ name: 'email' })
              return
            }
            throw err
          }
        }}
        resend={() => sendCode(step.email, true)}
        submitLabel={t('signIn.email.verify')}
        back={{
          label: t('signIn.email.differentEmail'),
          onClick: () => setStep({ name: 'email' }),
        }}
      />
    )
  }

  return (
    <form onSubmit={submitEmail} noValidate className="flex flex-col gap-4">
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
      <Input
        ref={emailRef}
        label={t('signIn.email.label')}
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        spellCheck={false}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value)
          if (refusal?.field === 'email') setRefusal(null)
        }}
        error={refusal?.field === 'email' ? refusal.message : undefined}
      />
      <Button type="submit" variant="secondary" loading={send.isPending}>
        {t('signIn.email.send')}
      </Button>
    </form>
  )
}
