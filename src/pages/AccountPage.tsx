import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, type Me } from '../api/client'
import { useMe, useUnlinkUpt } from '../api/useAccount'
import { useAuth } from '../auth'
import { updateUser } from '../auth/session'
import { AddEmail } from '../auth/AddEmail'
import { ChangeEmail } from '../auth/ChangeEmail'
import { useWaitMessage } from '../auth/codeFlow'
import { PersonalEmailPrompt } from '../auth/PersonalEmailPrompt'
import { ProblemMessage } from '../auth/ProblemMessage'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { Button } from '../components/Button'
import { DeleteAccount } from '../components/DeleteAccount'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { useDateTimeFormat } from '../i18n/format'

/** The account: how the student signs in (email, UPT), deleting it, and signing out. */
export function AccountPage() {
  const { t } = useTranslation()
  const { user, signOut, linkUpt } = useAuth()
  // Re-read on every visit: UPT may have been linked or unlinked on another device.
  const me = useMe()
  if (!user) return null

  const startLinkingUpt = () => void linkUpt()

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="m-0 text-title text-ink">{t('account.title')}</h1>
        <p className="m-0 text-body text-ink-muted">
          <Breakable>{user.displayName}</Breakable>
        </p>
      </header>

      <SavedDataNotice query={me} />

      <SignInMethods user={user} startLinkingUpt={startLinkingUpt} />

      <section aria-labelledby="account-delete" className="flex flex-col gap-3">
        <h2 id="account-delete" className="m-0 text-heading text-danger">
          {t('deleteAccount.title')}
        </h2>
        <p className="m-0 max-w-prose text-body-small text-ink-soft">{t('deleteAccount.body')}</p>
        <DeleteAccount user={user} />
      </section>

      <div className="border-t border-line pt-6">
        <Button variant="secondary" onClick={() => void signOut()}>
          <Icon name="logout" size={18} />
          {t('auth.signOut')}
        </Button>
      </div>
    </section>
  )
}

function SignInMethods({ user, startLinkingUpt }: { user: Me; startLinkingUpt: () => void }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const { uptBusy, uptWaiting, uptOutcome, clearUptOutcome } = useAuth()
  const unlink = useUnlinkUpt()
  const [confirming, setConfirming] = useState(false)
  const [changing, setChanging] = useState(false)
  const [emailSaved, setEmailSaved] = useState<'added' | 'changed' | null>(null)
  // The "Add an email" button goes away with the dialog it opened: focus the confirmation instead
  // (and after a change, so the new address is read out).
  const savedRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (emailSaved) savedRef.current?.focus()
  }, [emailSaved])
  const waitMessage = useWaitMessage()
  const upt = user.identities.find((item) => item.provider === 'upt-microsoft')
  const linkOutcome = uptOutcome?.intent === 'link' ? uptOutcome : null
  // Without an email, UPT is the only way back in: the API refuses to unlink it.
  const canUnlink = user.email !== null

  const unlinkRefusal =
    unlink.error instanceof ApiError && unlink.error.type === 'last-sign-in-method'
      ? t('account.upt.lastMethod')
      : unlink.isError
        ? (waitMessage(unlink.error) ?? t('account.upt.unlinkFailed'))
        : null

  return (
    <section aria-labelledby="account-methods" className="flex flex-col gap-4">
      <h2 id="account-methods" className="m-0 text-heading text-ink">
        {t('account.methodsTitle')}
      </h2>

      <PersonalEmailPrompt
        user={user}
        closedClassName="-mt-4"
        headingLevel="h3"
        onLinkUpt={() => {
          unlink.reset()
          startLinkingUpt()
        }}
      />

      {linkOutcome && (
        <Banner
          tone={linkOutcome.problem ? 'error' : 'success'}
          role={linkOutcome.problem ? 'alert' : 'status'}
          dismissLabel={t('signIn.dismiss')}
          onDismiss={clearUptOutcome}
        >
          {linkOutcome.problem ? (
            <ProblemMessage problem={linkOutcome.problem} />
          ) : (
            t('account.upt.linked')
          )}
        </Banner>
      )}
      {unlinkRefusal && (
        <Banner tone="error" role="alert">
          {unlinkRefusal}
        </Banner>
      )}
      {emailSaved && user.email && (
        <div ref={savedRef} tabIndex={-1} className="outline-none">
          <Banner
            tone="success"
            role="status"
            dismissLabel={t('signIn.dismiss')}
            onDismiss={() => setEmailSaved(null)}
          >
            {emailSaved === 'added'
              ? t('account.email.added', { email: user.email })
              : t('account.email.changed', { email: user.email })}
          </Banner>
        </div>
      )}
      {unlink.isSuccess && !upt && (
        <Banner tone="success" role="status">
          {t('account.upt.unlinked')}
        </Banner>
      )}

      <dl className="m-0 flex flex-col divide-y divide-line border-y border-line">
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <dt className="text-label text-ink">{t('account.email.label')}</dt>
            {user.email ? (
              <dd className="m-0 text-body-small text-ink-soft">
                <Breakable>{user.email}</Breakable>
              </dd>
            ) : (
              <dd className="m-0 flex flex-col gap-0.5 text-body-small text-ink-soft">
                <span>{t('account.email.none')}</span>
                <span className="text-ink-muted">{t('account.email.why')}</span>
              </dd>
            )}
          </div>
          {user.email ? (
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0 self-start sm:self-auto"
              onClick={() => {
                setEmailSaved(null)
                setChanging(true)
              }}
            >
              {t('account.email.change')}
            </Button>
          ) : (
            <AddEmail
              onAdded={(me) => {
                updateUser(me)
                setEmailSaved('added')
              }}
            />
          )}
        </div>

        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <dt className="text-label text-ink">{t('account.upt.label')}</dt>
            <dd className="m-0 flex flex-col gap-0.5 text-body-small text-ink-soft">
              {upt ? (
                <>
                  <span>
                    <Breakable>{upt.email ?? t('account.upt.linkedNoEmail')}</Breakable>
                  </span>
                  <span className="text-caption text-ink-muted">
                    {t('account.upt.linkedOn', { date: format.date(Date.parse(upt.linkedAt)) })}
                  </span>
                </>
              ) : (
                <>
                  <span>{t('account.upt.notLinked')}</span>
                  <span className="text-ink-muted" aria-live="polite">
                    {uptWaiting === 'link' ? t('account.upt.waiting') : t('account.upt.why')}
                  </span>
                </>
              )}
            </dd>
          </div>
          {upt ? (
            <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
              <Button
                variant="secondary"
                size="sm"
                disabled={!canUnlink}
                onClick={() => {
                  unlink.reset()
                  setConfirming(true)
                }}
              >
                {t('account.upt.unlink')}
              </Button>
              {!canUnlink && (
                <span className="max-w-60 text-caption text-ink-muted sm:text-right">
                  {t('account.upt.lastMethod')}
                </span>
              )}
            </div>
          ) : (
            <Button
              size="sm"
              className="shrink-0 self-start sm:self-auto"
              loading={uptBusy}
              onClick={() => {
                unlink.reset()
                startLinkingUpt()
              }}
            >
              {t('account.upt.link')}
            </Button>
          )}
        </div>
      </dl>

      <ChangeEmail
        user={user}
        open={changing}
        onClose={() => setChanging(false)}
        onChanged={(me) => {
          updateUser(me)
          setEmailSaved('changed')
        }}
        onLinkUpt={() => {
          unlink.reset()
          startLinkingUpt()
        }}
      />

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        busy={unlink.isPending}
        title={t('account.upt.unlinkTitle')}
        description={t('account.upt.unlinkBody', { email: user.email ?? '' })}
      >
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            onClick={() => setConfirming(false)}
            disabled={unlink.isPending}
            data-autofocus
          >
            {t('account.upt.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={unlink.isPending}
            onClick={() => {
              clearUptOutcome()
              unlink.mutate(undefined, { onSettled: () => setConfirming(false) })
            }}
          >
            {t('account.upt.unlinkConfirm')}
          </Button>
        </div>
      </Dialog>
    </section>
  )
}
