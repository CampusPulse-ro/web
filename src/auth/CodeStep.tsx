import { useEffect, useRef, useState, type ClipboardEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { useDateTimeFormat } from '../i18n/format'
import { useCodeRefusal, type Refusal, type SentCode } from './codeFlow'

const codeLength = 6

/** The first six digits in what was typed or pasted ("123 456", "Your code: 123456"). */
function digitsOf(text: string): string {
  return text.replace(/\D/g, '').slice(0, codeLength)
}

/** Ticks every second, for the resend countdown and the code's expiry. */
function useSeconds(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

export interface CodeStepProps {
  /** Where the code went, shown in bold: an address, or the API's masked hint. */
  sentTo: string
  sent: SentCode
  /** A new code was sent (not the first): says only the newest one works. */
  resent: boolean
  /** Checks the code; rejects with the API's refusal (`invalid-code`, `code-burned`, …). */
  verify: (code: string) => Promise<unknown>
  /** Asks for a new code; rejects with the API's refusal (`too-many-codes`, …). */
  resend: () => Promise<unknown>
  submitLabel: string
  /** A way back (another address, or the previous choice). */
  back?: { label: string; onClick: () => void }
  /** Told while a check or a new code is under way (a dialog then can't be closed mid-way). */
  onBusyChange?: (busy: boolean) => void
}

/**
 * The 6-digit code step shared by every flow that emails a code (sign in, reconnect UPT, add an
 * email). A typed or pasted code is checked as soon as it has six digits; a new one can be asked
 * for after the API's cooldown; a wrong code stays selected so typing replaces it.
 */
export function CodeStep({
  sentTo,
  sent,
  resent,
  verify,
  resend,
  submitLabel,
  back,
  onBusyChange,
}: CodeStepProps) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const refusalOf = useCodeRefusal()
  const now = useSeconds()
  const [code, setCode] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const codeRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    onBusyChange?.(verifying || resending)
  }, [verifying, resending, onBusyChange])
  // Gone mid-check (the flow moved on, or Back): not busy any more, or a dialog stays locked.
  useEffect(() => () => onBusyChange?.(false), [onBusyChange])

  // Focus starts in the code field, and comes back to it after a new code.
  useEffect(() => {
    codeRef.current?.focus()
  }, [sent])

  const check = (value: string) => {
    if (verifying) return
    setRefusal(null)
    setVerifying(true)
    verify(value)
      .catch((err: unknown) => {
        const next = refusalOf(err)
        setRefusal(next)
        if (next.field === 'code') {
          // Burned: the code is dead, so clear it. Wrong: keep it selected, so typing replaces it.
          if (err instanceof ApiError && err.type === 'code-burned') setCode('')
          window.setTimeout(() => {
            codeRef.current?.focus()
            codeRef.current?.select()
          })
        }
      })
      .finally(() => setVerifying(false))
  }

  const askAgain = () => {
    setRefusal(null)
    setResending(true)
    resend()
      .then(() => setCode(''))
      .catch((err: unknown) => setRefusal(refusalOf(err)))
      .finally(() => setResending(false))
  }

  const changeCode = (text: string) => {
    const digits = digitsOf(text)
    setCode(digits)
    if (refusal?.field === 'code') setRefusal(null)
    if (digits.length === codeLength) check(digits)
  }

  const pasteCode = (event: ClipboardEvent<HTMLInputElement>) => {
    // Pasted text may hold spaces or words around the code; take its digits whole.
    event.preventDefault()
    changeCode(event.clipboardData.getData('text'))
  }

  const secondsToResend = Math.max(0, Math.ceil((sent.resendAt - now) / 1000))
  const expired = now >= sent.expiresAt

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (code.length === codeLength) check(code)
        else codeRef.current?.focus()
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <p className="m-0 text-body text-ink-soft">
        <Trans
          t={t}
          i18nKey="signIn.email.codeSentTo"
          values={{ email: sentTo }}
          components={{ email: <strong className="font-semibold break-words text-ink" /> }}
        />
      </p>

      {resent && !refusal && (
        <p role="status" className="m-0 text-body-small text-ink-muted">
          {t('signIn.email.resent')}
        </p>
      )}
      {refusal && refusal.field !== 'code' && (
        <Banner tone="error" role="alert">
          {refusal.message}
        </Banner>
      )}

      <Input
        ref={codeRef}
        label={t('signIn.email.codeLabel')}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        spellCheck={false}
        value={code}
        onChange={(event) => changeCode(event.target.value)}
        onPaste={pasteCode}
        readOnly={verifying}
        error={
          refusal?.field === 'code'
            ? refusal.message
            : expired
              ? t('signIn.email.errors.expired')
              : undefined
        }
        hint={
          expired ? undefined : t('signIn.email.codeHint', { time: format.time(sent.expiresAt) })
        }
        inputClassName="h-14 text-center text-title tracking-widest tabular-nums"
      />

      <Button type="submit" loading={verifying}>
        {submitLabel}
      </Button>

      <div className="flex flex-col items-start gap-1">
        {back && (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-3"
            disabled={verifying || resending}
            onClick={() => {
              setRefusal(null)
              back.onClick()
            }}
          >
            {back.label}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3"
          disabled={secondsToResend > 0}
          loading={resending}
          onClick={askAgain}
        >
          {secondsToResend > 0
            ? t('signIn.email.resendIn', { seconds: secondsToResend })
            : t('signIn.email.resend')}
        </Button>
      </div>
    </form>
  )
}
