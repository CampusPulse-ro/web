import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ApiError, type CampusVirtualStatus, type Me } from '../api/client'
import { useCampusVirtual, useDisconnectCampusVirtual } from '../api/useCampusVirtual'
import { useAuth } from '../auth'
import { useWaitMessage } from '../auth/codeFlow'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { List, ListItem, SectionTitle } from '../components/List'
import { Modal, ModalActions } from '../components/Modal'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { buttonClasses } from '../components/styles'
import { useDateTimeFormat } from '../i18n/format'
import { capturedRedirect, forgetToken } from './callback'
import { useCampusVirtualConnect } from './connectContext'
import {
  clearConnectProblem,
  problemOf,
  reportConnectProblem,
  retryable,
  sendToken,
  useConnectProblem,
  type ConnectProblem,
} from './connectProblem'
import { logoutUrl } from './launch'

/**
 * Profile → Campus Virtual (CampusPulse-ro/web#83): whether it is connected, as whom and since
 * when; not connected (Connect); or expired (connect again). Disconnecting asks first and names
 * what stops working. Without UPT linked there's nothing to connect yet; a browser that can't
 * receive Campus Virtual's answer says where to connect instead. A connect that was refused is
 * told here, on top, with its way forward (#133).
 */
export function CampusVirtualSection({ user }: { user: Me }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  const status = useCampusVirtual(user.uptLinked)
  const disconnect = useDisconnectCampusVirtual()
  const [confirming, setConfirming] = useState(false)

  const notConfigured =
    status.error instanceof ApiError && status.error.type === 'campus-virtual-not-configured'

  let content: ReactNode
  if (!user.uptLinked) {
    content = (
      <List>
        <ListItem
          icon="menuBook"
          headline={t('campusVirtual.profile.notConnected')}
          supporting={t('campusVirtual.profile.needsUpt')}
        />
      </List>
    )
  } else if (status.data) {
    content = (
      <Connection
        status={status.data}
        startDisconnect={() => {
          disconnect.reset()
          setConfirming(true)
        }}
      />
    )
  } else if (notConfigured) {
    content = (
      <List>
        <ListItem
          icon="cloudOff"
          headline={t('campusVirtual.profile.notConnected')}
          supporting={t('campusVirtual.profile.notConfigured')}
        />
      </List>
    )
  } else if (status.fetchStatus === 'paused') {
    content = <NothingSaved />
  } else if (status.isError) {
    content = (
      <LoadError onRetry={() => void status.refetch()} retrying={status.isFetching}>
        {t('campusVirtual.profile.loadFailed')}
      </LoadError>
    )
  } else {
    content = (
      <div role="status" aria-label={t('campusVirtual.profile.loading')}>
        <Skeleton className="h-18 rounded-lg-inc" />
      </div>
    )
  }

  return (
    <section aria-labelledby="profile-campus-virtual">
      <SectionTitle id="profile-campus-virtual">{t('campusVirtual.name')}</SectionTitle>
      <RefusedConnect />
      {disconnect.isError && (
        <Banner tone="error" role="alert" className="mb-3">
          {waitMessage(disconnect.error) ?? t('campusVirtual.profile.disconnectFailed')}
        </Banner>
      )}
      {content}
      <p className="m-0 px-1 pt-3 text-body-s text-on-surface-variant">
        <Trans
          t={t}
          i18nKey="campusVirtual.profile.keptSafe"
          components={{ privacy: <Link to="/privacy" className="cp-link" /> }}
        />
      </p>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        busy={disconnect.isPending}
        variant="dialog"
        icon="linkOff"
        title={t('campusVirtual.profile.disconnectTitle')}
        description={t('campusVirtual.profile.disconnectBody')}
      >
        <ModalActions>
          <Button
            variant="text"
            onClick={() => setConfirming(false)}
            disabled={disconnect.isPending}
            data-autofocus
          >
            {t('campusVirtual.profile.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={disconnect.isPending}
            onClick={() =>
              disconnect.mutate(undefined, {
                onSuccess: () => snack(t('campusVirtual.profile.disconnected')),
                onSettled: () => setConfirming(false),
              })
            }
          >
            {t('campusVirtual.profile.disconnectConfirm')}
          </Button>
        </ModalActions>
      </Modal>
    </section>
  )
}

/** The rows for a known connection state. */
function Connection({
  status,
  startDisconnect,
}: {
  status: CampusVirtualStatus
  startDisconnect: () => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const { supported, connect, leaving } = useCampusVirtualConnect()
  const name = status.moodleUser?.fullName ?? null

  const disconnectRow = (
    <ListItem
      icon="linkOff"
      headline={t('campusVirtual.profile.disconnect')}
      onClick={startDisconnect}
    />
  )

  if (status.status === 'connected') {
    return (
      <List>
        <ListItem
          leading={<Icon name="checkCircle" className="text-success" />}
          headline={
            name ? (
              <Breakable>{t('campusVirtual.profile.connectedAs', { name })}</Breakable>
            ) : (
              t('campusVirtual.profile.connected')
            )
          }
          supporting={
            <>
              {status.connectedAt && (
                <span className="block">
                  {t('campusVirtual.profile.connectedSince', {
                    date: format.date(Date.parse(status.connectedAt)),
                  })}
                </span>
              )}
              {status.expiresAt && (
                <>
                  <span className="block">
                    {t('campusVirtual.profile.connectedUntil', {
                      date: format.date(Date.parse(status.expiresAt)),
                    })}
                  </span>
                  <span className="block text-body-s">
                    {t('campusVirtual.profile.connectedUntilWhy')}
                  </span>
                </>
              )}
            </>
          }
        />
        {disconnectRow}
      </List>
    )
  }

  const expired = status.status === 'reconnect'
  const action = supported ? (
    <Button size="sm" icon="link" loading={leaving} onClick={() => connect('profile')}>
      {expired ? t('campusVirtual.profile.connectAgain') : t('campusVirtual.profile.connect')}
    </Button>
  ) : undefined
  const why = supported
    ? expired
      ? t('campusVirtual.profile.expiredBody')
      : t('campusVirtual.profile.notConnectedBody')
    : t('campusVirtual.unsupported')

  return (
    <List>
      <ListItem
        leading={
          <Icon
            name={expired ? 'warning' : 'menuBook'}
            className={expired ? 'text-error' : undefined}
          />
        }
        wrapTrailing
        headline={
          expired
            ? status.refusedAt
              ? t('campusVirtual.profile.expiredOn', {
                  date: format.date(Date.parse(status.refusedAt)),
                })
              : t('campusVirtual.profile.expired')
            : t('campusVirtual.profile.notConnected')
        }
        supporting={
          <>
            {expired && name && (
              <span className="block">
                <Breakable>{t('campusVirtual.profile.wasConnectedAs', { name })}</Breakable>
              </span>
            )}
            <span className="block">{why}</span>
          </>
        }
        trailing={action}
      />
      {expired && disconnectRow}
    </List>
  )
}

/**
 * A connect Campus Virtual refused (or that couldn't finish): what happened and the way forward,
 * as the callback page left it (`connectProblem.ts`). Shown where the student lands after it, and
 * brought into view.
 */
function RefusedConnect() {
  const { t } = useTranslation()
  const failure = useConnectProblem()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!failure) return
    box.current?.scrollIntoView({ block: 'center' })
    box.current?.focus({ preventScroll: true })
  }, [failure])
  if (!failure) return null
  return (
    <div ref={box} tabIndex={-1} className="mb-3 outline-none">
      <Banner
        tone="error"
        icon={failure.problem === 'rate-limited' ? 'history' : undefined}
        role="alert"
        dismissLabel={t('campusVirtual.connect.close')}
        onDismiss={clearConnectProblem}
      >
        <RefusedMessage failure={failure} />
        {/* Under the message, not beside it: two buttons would squeeze it into a column. */}
        <RefusedActions failure={failure} />
      </Banner>
    </div>
  )
}

function RefusedMessage({ failure }: { failure: ConnectProblem }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const { user } = useAuth()
  const { problem } = failure
  const uptEmail = user?.identities.find((item) => item.provider === 'upt-microsoft')?.email ?? null
  let body = t(`campusVirtual.callback.problems.${problem}.body`)
  if (problem === 'wrong-account' && uptEmail) {
    body = t('campusVirtual.callback.problems.wrong-account.bodyEmail', { email: uptEmail })
  }
  if (problem === 'rate-limited' && failure.retryAt) {
    body = t('problems.rateLimitedUntil', { time: format.time(failure.retryAt) })
  }
  return (
    <>
      <strong className="block font-medium">
        {t(`campusVirtual.callback.problems.${problem}.title`)}
      </strong>
      <span className="block">{body}</span>
      {problem === 'moodle-error' && failure.detail && (
        <span className="mt-1 block text-body-s break-words opacity-80">{failure.detail}</span>
      )}
    </>
  )
}

/** The way forward from a refused connect, by what went wrong, in a row under the message. */
function RefusedActions({ failure }: { failure: ConnectProblem }) {
  const actions = <RefusedButtons failure={failure} />
  return <div className="mt-3 flex flex-wrap gap-2 empty:hidden">{actions}</div>
}

function RefusedButtons({ failure }: { failure: ConnectProblem }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const { linkUpt, uptBusy } = useAuth()
  const { supported, connect, leaving } = useCampusVirtualConnect()
  const [retrying, setRetrying] = useState(false)
  const { problem, returnTo } = failure

  const connectAgain = supported ? (
    <Button
      size="sm"
      icon="refresh"
      loading={leaving}
      onClick={() => {
        clearConnectProblem()
        forgetToken()
        connect('again', returnTo)
      }}
    >
      {t('campusVirtual.callback.connectAgain')}
    </Button>
  ) : null

  switch (problem) {
    case 'needs-upt':
      return (
        <Button
          size="sm"
          icon="school"
          loading={uptBusy}
          onClick={() => {
            // The Microsoft window opens from this click; once linked, Campus Virtual connects.
            clearConnectProblem()
            forgetToken()
            void linkUpt()
          }}
        >
          {t('campusVirtual.callback.linkUpt')}
        </Button>
      )
    case 'wrong-account':
      return (
        <>
          <a
            href={logoutUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses('tonal', 'sm')}
          >
            {t('campusVirtual.callback.signOutOfCampusVirtual')}
          </a>
          {connectAgain}
        </>
      )
    case 'rate-limited':
    case 'not-configured':
      return null
  }

  // Campus Virtual or the API didn't answer: the same token can go again while it's in memory.
  const captured = capturedRedirect()
  if (retryable.has(problem) && captured.kind === 'token') {
    return (
      <Button
        size="sm"
        icon="refresh"
        loading={retrying}
        onClick={() => {
          setRetrying(true)
          sendToken(captured.token).then(
            (connected) => {
              forgetToken()
              clearConnectProblem()
              snack(
                connected.moodleUser
                  ? t('campusVirtual.callback.connectedAs', { name: connected.moodleUser.fullName })
                  : t('campusVirtual.callback.connected'),
              )
            },
            (err: unknown) => {
              setRetrying(false)
              const next = problemOf(err)
              if (!retryable.has(next.problem)) forgetToken()
              reportConnectProblem({ ...next, returnTo })
            },
          )
        }}
      >
        {t('campusVirtual.callback.tryAgain')}
      </Button>
    )
  }
  return connectAgain
}
