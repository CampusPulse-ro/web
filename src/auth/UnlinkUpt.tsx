import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ApiError, type UnlinkUptProblem } from '../api/client'
import { useStartUnlinkUpt, type useUnlinkUpt } from '../api/useAccount'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { Button } from '../components/Button'
import { Modal, ModalActions } from '../components/Modal'
import { Steps } from '../components/Steps'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { sentCodeOf, useCodeRefusal, type SentCode } from './codeFlow'
import { emailHintOf } from './codes'

type Step =
  | { name: 'confirm' }
  /** The account's email changed a short while ago: a code to the one before it comes first. */
  | { name: 'offer'; emailHint: string }
  | { name: 'code'; emailHint: string; sent: SentCode; resent: boolean }

const isType = (err: unknown, type: UnlinkUptProblem['type']) =>
  err instanceof ApiError && err.type === type

/**
 * Unlinks UPT after a confirmation, and after a code when the API asks for one
 * (`unlink-code-required`). Every other refusal closes the dialog: the page says it (`unlink`'s
 * own error).
 */
export function UnlinkUpt({
  open,
  body,
  unlink,
  onStart,
  onClose,
}: {
  open: boolean
  /** What changes. */
  body: string
  unlink: ReturnType<typeof useUnlinkUpt>
  onStart: () => void
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const start = useStartUnlinkUpt()
  const refusalOf = useCodeRefusal()
  const [step, setStep] = useState<Step>({ name: 'confirm' })
  const [problem, setProblem] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  // Every opening starts at the question (state reset while rendering, React's pattern).
  const [shown, setShown] = useState(open)
  if (shown !== open) {
    setShown(open)
    if (open) {
      setStep({ name: 'confirm' })
      setProblem(null)
    }
  }
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : currentLanguage()

  const confirm = () => {
    onStart()
    unlink.mutate(undefined, {
      onSuccess: onClose,
      onError: (err) => {
        if (!isType(err, 'unlink-code-required')) return onClose()
        unlink.reset()
        setStep({ name: 'offer', emailHint: emailHintOf((err as ApiError).body) })
      },
    })
  }

  const send = async (resent: boolean) => {
    const sent = await start.mutateAsync(language)
    setStep({ name: 'code', emailHint: sent.emailHint, sent: sentCodeOf(sent), resent })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={unlink.isPending || start.isPending || checking}
      variant="dialog"
      icon="linkOff"
      title={t('account.upt.unlinkTitle')}
      description={step.name === 'confirm' ? body : undefined}
    >
      <Steps step={step.name} direction={1}>
        {step.name === 'code' ? (
          <CodeStep
            sentTo={step.emailHint}
            sent={step.sent}
            resent={step.resent}
            verify={async (code) => {
              await unlink.mutateAsync(code)
              onClose()
            }}
            resend={() => send(true)}
            submitLabel={t('account.upt.unlinkConfirm')}
            back={{ label: t('account.upt.cancel'), onClick: onClose }}
            onBusyChange={setChecking}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {step.name === 'offer' && (
              <p className="m-0 text-body-m text-on-surface-variant">
                <Trans
                  t={t}
                  i18nKey="account.upt.codeFirst"
                  values={{ email: step.emailHint }}
                  components={{
                    email: <Breakable as="strong" className="font-semibold text-on-surface" />,
                  }}
                />
              </p>
            )}
            {problem && (
              <Banner tone="error" role="alert">
                {problem}
              </Banner>
            )}
            <ModalActions>
              <Button
                variant="text"
                onClick={onClose}
                disabled={unlink.isPending || start.isPending}
                data-autofocus
              >
                {t('account.upt.cancel')}
              </Button>
              {step.name === 'offer' ? (
                <Button
                  loading={start.isPending}
                  onClick={() => {
                    setProblem(null)
                    send(false).catch((err: unknown) => setProblem(refusalOf(err).message))
                  }}
                >
                  {t('signIn.email.send')}
                </Button>
              ) : (
                <Button variant="danger" loading={unlink.isPending} onClick={confirm}>
                  {t('account.upt.unlinkConfirm')}
                </Button>
              )}
            </ModalActions>
          </div>
        )}
      </Steps>
    </Modal>
  )
}
