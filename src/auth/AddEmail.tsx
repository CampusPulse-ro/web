import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Me } from '../api/client'
import { useStartAddEmail, useVerifyAddEmail } from '../api/useAccount'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Modal, ModalActions } from '../components/Modal'
import { Steps } from '../components/Steps'
import { TextField } from '../components/TextField'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { looksLikeEmail, sentCodeOf, useCodeRefusal, type Refusal, type SentCode } from './codeFlow'

type Step = { name: 'email' } | { name: 'code'; email: string; sent: SentCode; resent: boolean }

/**
 * "Add an email" for an account that has none (made with UPT, whose address another account had
 * or isn't a UPT one): the address, then the code sent to it. With an email the student can sign
 * in without UPT, and so unlink UPT. Changing it later is `ChangeEmail`.
 */
export function AddEmail({ onAdded }: { onAdded: (me: Me) => void }) {
  const { t, i18n } = useTranslation()
  const refusalOf = useCodeRefusal()
  const start = useStartAddEmail()
  const verify = useVerifyAddEmail()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>({ name: 'email' })
  const [email, setEmail] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  // Counts closings: an answer for an earlier opening (closed with a second Escape while the
  // code was on its way, maybe opened again since) must not show its step or its refusal.
  const opening = useRef(0)

  useEffect(() => {
    if (open && step.name === 'email') emailRef.current?.focus()
  }, [open, step.name])

  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : currentLanguage()

  const close = () => {
    opening.current += 1
    setOpen(false)
    setStep({ name: 'email' })
    setRefusal(null)
  }

  /** Sends the code; an answer that comes after the dialog was closed is dropped, refusal too. */
  const sendCode = async (address: string, resent: boolean) => {
    const mine = opening.current
    let sent
    try {
      sent = await start.mutateAsync({ email: address, language })
    } catch (err) {
      if (mine !== opening.current) return
      throw err
    }
    if (mine !== opening.current) return
    setStep({ name: 'code', email: address, sent: sentCodeOf(sent), resent })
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
    sendCode(address, false).catch((err: unknown) => setRefusal(refusalOf(err)))
  }

  return (
    <>
      <Button variant="tonal" size="sm" icon="add" onClick={() => setOpen(true)}>
        {t('account.email.add')}
      </Button>
      <Modal
        variant="sheet"
        open={open}
        onClose={close}
        busy={start.isPending || verify.isPending}
        title={t('account.email.addTitle')}
        description={step.name === 'email' ? t('account.email.addBody') : undefined}
      >
        <Steps step={step.name} direction={step.name === 'code' ? 1 : -1}>
          {step.name === 'code' ? (
            <CodeStep
              sentTo={step.email}
              sent={step.sent}
              resent={step.resent}
              verify={async (code) => {
                const me = await verify.mutateAsync({ email: step.email, code })
                close()
                onAdded(me)
              }}
              resend={() => sendCode(step.email, true)}
              submitLabel={t('account.email.addSubmit')}
              back={{
                label: t('signIn.email.differentEmail'),
                onClick: () => setStep({ name: 'email' }),
              }}
            />
          ) : (
            <form onSubmit={submitEmail} noValidate className="flex flex-col gap-4">
              {refusal && refusal.field !== 'email' && (
                <Banner tone="error" role="alert">
                  {refusal.message}
                </Banner>
              )}
              <TextField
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
    </>
  )
}
