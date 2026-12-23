import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, type Me, type ProblemType } from '../api/client'
import { refreshMe, useStartChangeEmail, useVerifyChangeEmail } from '../api/useAccount'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Modal, ModalActions } from '../components/Modal'
import { Steps } from '../components/Steps'
import { TextField } from '../components/TextField'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { looksLikeEmail, sentCodeOf, useCodeRefusal, type Refusal, type SentCode } from './codeFlow'
import { settlePersonalEmail } from './personalEmailState'

type Step =
  | { name: 'email' }
  | { name: 'code'; email: string; sent: SentCode; resent: boolean; currentRequired: boolean }

/** Refusals of the check that mean the codes can't work any more: back to the address. */
const startAgain = new Set<ProblemType>([
  'email-changed',
  'current-code-required',
  'email-in-use',
  'no-email',
])
/** Refusals that mean the account changed elsewhere (its email, or UPT unlinked): re-read it. */
const accountChanged = new Set<ProblemType>(['email-changed', 'current-code-required', 'no-email'])

export interface ChangeEmailProps {
  user: Me
  open: boolean
  onClose: () => void
  /** The email changed: the account as it is now. Called once the dialog has closed. */
  onChanged: (me: Me) => void
  /** Opened from "Where should we send your sign-in codes?": worded as adding a personal address. */
  personal?: boolean
  /**
   * Links UPT. Offered first when the email is a UPT one and UPT isn't linked: linked, only the
   * new address needs a code, and nothing goes to the UPT mail (where codes land in Junk).
   */
  onLinkUpt: () => void
}

/**
 * "Change email": the new address, then the code sent to it, and (no UPT linked, so the API wants
 * proof from the current address too) a second code sent to the current address. The student
 * then signs in, and gets codes, at the new address.
 */
export function ChangeEmail({
  user,
  open,
  onClose,
  onChanged,
  personal = false,
  onLinkUpt,
}: ChangeEmailProps) {
  const { t, i18n } = useTranslation()
  const refusalOf = useCodeRefusal()
  const start = useStartChangeEmail()
  const verify = useVerifyChangeEmail()
  const [step, setStep] = useState<Step>({ name: 'email' })
  const [email, setEmail] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  // Counts closings: an answer for an earlier opening (closed with a second Escape while the
  // codes were on their way, maybe opened again since) must not show its step or its refusal.
  const opening = useRef(0)

  // Focus the address (not the "link UPT first" button above it) on opening and on coming back.
  useEffect(() => {
    if (open && step.name === 'email') emailRef.current?.focus()
  }, [open, step.name])

  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : currentLanguage()
  const suggestLinkingUpt = user.emailIsUpt && !user.uptLinked

  const close = () => {
    opening.current += 1
    onClose()
    setStep({ name: 'email' })
    setEmail('')
    setRefusal(null)
  }

  /** A refusal shown at the address; the account is re-read when it says it changed elsewhere. */
  const refuse = (err: unknown) => {
    setRefusal(refusalOf(err))
    if (err instanceof ApiError && err.type && accountChanged.has(err.type)) void refreshMe()
  }

  /** Sends the codes; an answer that comes after the dialog was closed is dropped, refusal too. */
  const sendCodes = async (address: string, resent: boolean) => {
    const mine = opening.current
    let sent
    try {
      sent = await start.mutateAsync({ email: address, language })
    } catch (err) {
      if (mine !== opening.current) return
      throw err
    }
    if (mine !== opening.current) return
    setStep({
      name: 'code',
      email: address,
      sent: sentCodeOf(sent),
      resent,
      currentRequired: sent.currentCodeRequired,
    })
  }

  const submitEmail = (event: FormEvent) => {
    event.preventDefault()
    const address = email.trim()
    const problem = !address
      ? t('signIn.email.errors.emailRequired')
      : !looksLikeEmail(address)
        ? t('signIn.email.errors.invalidEmail')
        : address.toLowerCase() === user.email?.toLowerCase()
          ? t('signIn.email.errors.emailUnchanged')
          : null
    if (problem) {
      setRefusal({ field: 'email', message: problem })
      emailRef.current?.focus()
      return
    }
    setRefusal(null)
    sendCodes(address, false).catch(refuse)
  }

  const checkCodes = async (address: string, code: string, currentCode?: string) => {
    const mine = opening.current
    let me: Me
    try {
      me = await verify.mutateAsync({ email: address, code, currentCode, language })
    } catch (err) {
      // The account changed under the codes (another device): say why, from the address again.
      if (
        mine === opening.current &&
        err instanceof ApiError &&
        err.type &&
        startAgain.has(err.type)
      ) {
        refuse(err)
        setStep({ name: 'email' })
        return
      }
      throw err
    }
    close()
    settlePersonalEmail(me.id)
    onChanged(me)
  }

  const description =
    step.name !== 'email'
      ? undefined
      : personal
        ? user.uptLinked
          ? t('account.email.personalBody', { email: user.email ?? '' })
          : t('account.email.personalBodyBoth', { email: user.email ?? '' })
        : user.uptLinked
          ? t('account.email.changeBody')
          : t('account.email.changeBodyBoth', { email: user.email ?? '' })

  return (
    <Modal
      variant="sheet"
      open={open}
      onClose={close}
      busy={start.isPending || verify.isPending}
      title={personal ? t('account.email.personalTitle') : t('account.email.changeTitle')}
      description={description && `${description} ${t('account.devices.onEmailChange')}`}
    >
      <Steps step={step.name} direction={step.name === 'code' ? 1 : -1}>
        {step.name === 'code' ? (
          <CodeStep
            sentTo={step.email}
            current={step.currentRequired && user.email ? { sentTo: user.email } : undefined}
            sent={step.sent}
            resent={step.resent}
            verify={(code, currentCode) => checkCodes(step.email, code, currentCode)}
            resend={() =>
              sendCodes(step.email, true).catch((err: unknown) => {
                // As at the check: the account changed, or the address was taken, meanwhile.
                if (err instanceof ApiError && err.type && startAgain.has(err.type)) {
                  refuse(err)
                  setStep({ name: 'email' })
                  return
                }
                throw err
              })
            }
            submitLabel={personal ? t('account.email.addSubmit') : t('account.email.changeSubmit')}
            back={{
              label: t('signIn.email.differentEmail'),
              onClick: () => setStep({ name: 'email' }),
            }}
          />
        ) : (
          <form onSubmit={submitEmail} noValidate className="flex flex-col gap-4">
            {suggestLinkingUpt && (
              // The button under the text, not beside it: the dialog is too narrow for both.
              <Banner tone="info">
                <div className="flex flex-col items-start gap-3">
                  <span>{t('account.email.linkUptFirst')}</span>
                  <Button
                    variant="tonal"
                    size="sm"
                    icon="school"
                    disabled={start.isPending}
                    onClick={() => {
                      close()
                      onLinkUpt()
                    }}
                  >
                    {t('account.email.linkUptFirstAction')}
                  </Button>
                </div>
              </Banner>
            )}
            {refusal && refusal.field !== 'email' && (
              <Banner tone="error" role="alert">
                {refusal.message}
              </Banner>
            )}
            <TextField
              ref={emailRef}
              label={t('account.email.newLabel')}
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
            <ModalActions>
              <Button variant="text" onClick={close} disabled={start.isPending}>
                {t('account.upt.cancel')}
              </Button>
              <Button type="submit" loading={start.isPending}>
                {t('signIn.email.send')}
              </Button>
            </ModalActions>
          </form>
        )}
      </Steps>
    </Modal>
  )
}
