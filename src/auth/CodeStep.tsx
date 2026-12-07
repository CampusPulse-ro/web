import { useEffect, useRef, useState, type ClipboardEvent, type RefObject } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { Button } from '../components/Button'
import { TextField } from '../components/TextField'
import { useDateTimeFormat } from '../i18n/format'
import { useCodeRefusal, type SentCode } from './codeFlow'
import type { WrongCode } from '../api/client'
import { isDead, wrongCodesOf } from './codes'

const codeLength = 6

type Field = WrongCode['field']

/** What went wrong: a sentence per wrong field, or one for the whole step. */
interface Problems {
  banner: string | null
  code: string | null
  currentCode: string | null
}

const noProblems: Problems = { banner: null, code: null, currentCode: null }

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
  /**
   * A second code, sent to the account's current address (changing the email of an account
   * without UPT linked): two fields, each saying where its code went.
   */
  current?: { sentTo: string }
  sent: SentCode
  /** A new code was sent (not the first): says only the newest one works. */
  resent: boolean
  /** Checks the code(s); rejects with the API's refusal (`invalid-code`, `code-burned`, …). */
  verify: (code: string, currentCode?: string) => Promise<unknown>
  /** Asks for a new code; rejects with the API's refusal (`too-many-codes`, …). */
  resend: () => Promise<unknown>
  submitLabel: string
  /** A way back (another address, or the previous choice). */
  back?: { label: string; onClick: () => void }
  /** Told while a check or a new code is under way (a dialog then can't be closed mid-way). */
  onBusyChange?: (busy: boolean) => void
}

/**
 * The 6-digit code step shared by every flow that emails a code (sign in, reconnect UPT, add or
 * change an email). A typed or pasted code is checked as soon as every field has six digits; a
 * new one can be asked for after the API's cooldown; a wrong code stays selected so typing
 * replaces it, and with two fields only the wrong one(s) are marked (`wrongCodes`).
 */
export function CodeStep({
  sentTo,
  current,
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
  const [codes, setCodes] = useState<Record<Field, string>>({ code: '', currentCode: '' })
  const [problems, setProblems] = useState<Problems>(noProblems)
  // Burned or expired: only new codes help, so these stay read-only and out of focus until then.
  const [dead, setDead] = useState<Field[]>([])
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const codeRef = useRef<HTMLInputElement>(null)
  const currentRef = useRef<HTMLInputElement>(null)
  const resendRef = useRef<HTMLButtonElement>(null)
  const refs: Record<Field, RefObject<HTMLInputElement | null>> = {
    code: codeRef,
    currentCode: currentRef,
  }
  const fields: Field[] = current ? ['code', 'currentCode'] : ['code']

  useEffect(() => {
    onBusyChange?.(verifying || resending)
  }, [verifying, resending, onBusyChange])
  // Gone mid-check (the flow moved on, or Back): not busy any more, or a dialog stays locked.
  useEffect(() => () => onBusyChange?.(false), [onBusyChange])

  // Focus starts in the (first) code field, and comes back to it after a new code.
  useEffect(() => {
    codeRef.current?.focus()
  }, [sent])

  /**
   * Which fields a refusal names, the sentence for each (or one for the whole step), and which
   * are dead. A change lists every wrong code in `wrongCodes`, each burned or expired (only new
   * codes help) or just mistyped; a single code is named by the type alone.
   */
  const problemsOf = (err: unknown): Problems & { dead: Field[] } => {
    const type = err instanceof ApiError ? err.type : null
    const wrong = err instanceof ApiError ? wrongCodesOf(err.body) : []
    if (wrong.length > 0) {
      const sentence = (code: WrongCode) =>
        isDead(code)
          ? current
            ? t('signIn.email.errors.codeDead')
            : t('signIn.email.errors.codeDeadOne')
          : code.field === 'code'
            ? t('signIn.email.errors.codeWrong')
            : t('signIn.email.errors.invalidCurrentCode')
      const named = (field: Field) => wrong.find((item) => item.field === field)
      const code = named('code')
      const currentCode = named('currentCode')
      return {
        banner: null,
        code: code ? sentence(code) : null,
        currentCode: currentCode ? sentence(currentCode) : null,
        dead: wrong.filter(isDead).map((item) => item.field),
      }
    }
    // No `wrongCodes`: the type names the one wrong code.
    if (type === 'invalid-code') {
      return { ...noProblems, code: t('signIn.email.errors.invalidCode'), dead: [] }
    }
    if (type === 'code-burned') {
      return { ...noProblems, code: t('signIn.email.errors.codeBurned'), dead: ['code'] }
    }
    if (type === 'invalid-current-code') {
      return { ...noProblems, currentCode: t('signIn.email.errors.invalidCurrentCode'), dead: [] }
    }
    if (type === 'current-code-burned') {
      return {
        ...noProblems,
        currentCode: t('signIn.email.errors.codeDead'),
        dead: ['currentCode'],
      }
    }
    return { ...noProblems, banner: refusalOf(err).message, dead: [] }
  }

  const complete = (values: Record<Field, string>) =>
    fields.every((field) => values[field].length === codeLength)

  const check = (values: Record<Field, string>) => {
    if (verifying) return
    setProblems(noProblems)
    setVerifying(true)
    verify(values.code, current ? values.currentCode : undefined)
      .catch((err: unknown) => {
        const { dead: gone, ...next } = problemsOf(err)
        setProblems(next)
        setDead(gone)
        const wrong = fields.filter((field) => next[field])
        if (wrong.length === 0) return
        // Dead: clear it, only a new code helps. Mistyped: keep it selected, so typing replaces it.
        if (gone.length > 0) {
          setCodes((was) => ({ ...was, ...Object.fromEntries(gone.map((field) => [field, ''])) }))
        }
        const retype = wrong.find((field) => !gone.includes(field))
        window.setTimeout(() => {
          // Nothing to retype: on to "Send new codes" (while it counts down it takes no focus).
          if (!retype) return resendRef.current?.focus()
          const first = refs[retype].current
          first?.focus()
          first?.select()
        })
      })
      .finally(() => setVerifying(false))
  }

  const askAgain = () => {
    setProblems(noProblems)
    setResending(true)
    resend()
      .then(() => {
        setCodes({ code: '', currentCode: '' })
        setDead([])
      })
      .catch((err: unknown) => setProblems({ ...noProblems, banner: refusalOf(err).message }))
      .finally(() => setResending(false))
  }

  const changeCode = (field: Field, text: string) => {
    const next = { ...codes, [field]: digitsOf(text) }
    setCodes(next)
    if (problems[field]) setProblems((was) => ({ ...was, [field]: null }))
    // The other field still marked wrong: on to it (unless it's dead and only new codes help),
    // rather than spend a try on a code known to fail.
    const stillWrong = fields.find((other) => other !== field && problems[other])
    if (stillWrong && next[field].length === codeLength) {
      if (!dead.includes(stillWrong)) {
        refs[stillWrong].current?.focus()
        refs[stillWrong].current?.select()
      }
    } else if (complete(next)) check(next)
    // Two fields: a finished first code moves on to the second.
    else if (field === 'code' && current && next.code.length === codeLength) {
      currentRef.current?.focus()
    }
  }

  const pasteCode = (field: Field) => (event: ClipboardEvent<HTMLInputElement>) => {
    // Pasted text may hold spaces or words around the code; take its digits whole.
    event.preventDefault()
    changeCode(field, event.clipboardData.getData('text'))
  }

  const secondsToResend = Math.max(0, Math.ceil((sent.resendAt - now) / 1000))
  const expired = now >= sent.expiresAt
  const hint = expired
    ? undefined
    : t('signIn.email.codeHint', { time: format.time(sent.expiresAt) })

  const codeInput = (field: Field, label: string, withHint: boolean) => (
    <TextField
      ref={refs[field]}
      label={label}
      name={field}
      inputMode="numeric"
      autoComplete={field === 'code' ? 'one-time-code' : 'off'}
      pattern="[0-9]*"
      spellCheck={false}
      value={codes[field]}
      onChange={(event) => changeCode(field, event.target.value)}
      onPaste={pasteCode(field)}
      readOnly={verifying || dead.includes(field)}
      error={problems[field] ?? (expired ? t('signIn.email.errors.expired') : undefined)}
      hint={withHint ? hint : undefined}
      inputClassName="text-center text-headline-s tracking-widest tabular-nums"
    />
  )

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (complete(codes)) check(codes)
        else {
          const missing = fields.find(
            (field) => codes[field].length < codeLength && !dead.includes(field),
          )
          if (missing) refs[missing].current?.focus()
          else resendRef.current?.focus()
        }
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <p className="m-0 text-body-l text-on-surface-variant">
        {current ? (
          t('signIn.email.codesSentToBoth')
        ) : (
          <Trans
            t={t}
            i18nKey="signIn.email.codeSentTo"
            values={{ email: sentTo }}
            components={{
              email: <Breakable as="strong" className="font-semibold text-on-surface" />,
            }}
          />
        )}
      </p>

      {resent && !problems.banner && !problems.code && !problems.currentCode && (
        <p role="status" className="m-0 text-body-m text-on-surface-variant">
          {current ? t('signIn.email.resentBoth') : t('signIn.email.resent')}
        </p>
      )}
      {problems.banner && (
        <Banner tone="error" role="alert">
          {problems.banner}
        </Banner>
      )}

      {current ? (
        <>
          {codeInput('code', t('signIn.email.codeFrom', { email: sentTo }), false)}
          {codeInput('currentCode', t('signIn.email.codeFrom', { email: current.sentTo }), true)}
        </>
      ) : (
        codeInput('code', t('signIn.email.codeLabel'), true)
      )}

      <Button type="submit" size="lg" loading={verifying} className="mt-1 w-full">
        {submitLabel}
      </Button>

      <div className="flex flex-col items-start gap-1">
        {back && (
          <Button
            variant="text"
            icon="arrowBack"
            className="-ml-3"
            disabled={verifying || resending}
            onClick={() => {
              setProblems(noProblems)
              back.onClick()
            }}
          >
            {back.label}
          </Button>
        )}
        <Button
          ref={resendRef}
          variant="text"
          icon="refresh"
          className="-ml-3"
          disabled={secondsToResend > 0}
          loading={resending}
          onClick={askAgain}
        >
          {current
            ? secondsToResend > 0
              ? t('signIn.email.resendInBoth', { seconds: secondsToResend })
              : t('signIn.email.resendBoth')
            : secondsToResend > 0
              ? t('signIn.email.resendIn', { seconds: secondsToResend })
              : t('signIn.email.resend')}
        </Button>
      </div>
    </form>
  )
}
