import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { Button } from '../components/Button'
import { Modal, ModalActions } from '../components/Modal'
import { Steps } from '../components/Steps'
import { currentLanguage, isLanguage } from '../i18n'
import { CodeStep } from './CodeStep'
import { sentCodeOf, useCodeRefusal, type SentCode } from './codeFlow'
import { useAuth } from './context'
import { microsoftAccessToken } from './msal'
import { linkWithCode, startLink } from './uptAccount'

type Step = { name: 'offer' } | { name: 'code'; emailHint: string; sent: SentCode; resent: boolean }

/**
 * Linking UPT when the API first wants to know that it is the student (`link-code-required`): a code to
 * the account's email, then UPT is linked. The unlink's dialog, the other way round; wherever the
 * student is, because Microsoft may bring them back to any page. What stops the link itself (the UPT
 * account is someone else's) closes it: Profile says it, as without a code.
 */
export function LinkUptCode() {
  const { t, i18n } = useTranslation()
  const { uptLink, endUptLink } = useAuth()
  const refusalOf = useCodeRefusal()
  const [step, setStep] = useState<Step>({ name: 'offer' })
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  // Every link starts at the offer (state reset while rendering, React's pattern).
  const [shownFor, setShownFor] = useState(uptLink)
  if (uptLink && shownFor !== uptLink) {
    setShownFor(uptLink)
    setStep({ name: 'offer' })
    setProblem(null)
  }
  // What it says stays while it closes.
  if (!shownFor) return null
  const language = isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : currentLanguage()

  /** Ends with the account linked, or with why it can't be. */
  const ending = async <Result,>(work: Promise<Result>): Promise<Result | null> => {
    try {
      return await work
    } catch (err) {
      const type = err instanceof ApiError ? err.type : null
      if (type !== 'identity-in-use' && type !== 'already-linked') throw err
      endUptLink(err)
      return null
    }
  }

  const send = async (resent: boolean) => {
    const answer = await ending(startLink(shownFor, language))
    if (answer?.kind === 'linked') endUptLink(null, answer.me)
    else if (answer)
      setStep({
        name: 'code',
        emailHint: answer.emailHint || shownFor.emailHint,
        sent: sentCodeOf(answer),
        resent,
      })
  }

  const offer = () => {
    setProblem(null)
    setBusy(true)
    send(false)
      .catch((err: unknown) => setProblem(refusalOf(err).message))
      .finally(() => setBusy(false))
  }

  return (
    <Modal
      open={uptLink !== null}
      onClose={() => endUptLink()}
      busy={busy || checking}
      variant="dialog"
      icon="link"
      title={t('linkUpt.title')}
    >
      <Steps step={step.name} direction={1}>
        {step.name === 'code' ? (
          <CodeStep
            sentTo={step.emailHint}
            sent={step.sent}
            resent={step.resent}
            verify={async (code) => {
              const again = () => microsoftAccessToken('link')
              const me = await ending(linkWithCode(shownFor, code, again))
              if (me) endUptLink(null, me)
            }}
            resend={() => send(true)}
            submitLabel={t('account.upt.link')}
            back={{ label: t('account.upt.cancel'), onClick: () => endUptLink() }}
            onBusyChange={setChecking}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <p className="m-0 text-body-m text-on-surface-variant">
              <Trans
                t={t}
                i18nKey="account.upt.linkCode"
                values={{ email: shownFor.emailHint }}
                components={{
                  email: <Breakable as="strong" className="font-semibold text-on-surface" />,
                }}
              />
            </p>
            {problem && (
              <Banner tone="error" role="alert">
                {problem}
              </Banner>
            )}
            <ModalActions>
              <Button variant="text" onClick={() => endUptLink()} disabled={busy}>
                {t('account.upt.cancel')}
              </Button>
              <Button data-autofocus loading={busy} onClick={offer}>
                {t('signIn.email.send')}
              </Button>
            </ModalActions>
          </div>
        )}
      </Steps>
    </Modal>
  )
}
