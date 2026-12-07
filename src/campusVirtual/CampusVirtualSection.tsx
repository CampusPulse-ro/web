import { useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ApiError, type CampusVirtualStatus, type Me } from '../api/client'
import { useCampusVirtual, useDisconnectCampusVirtual } from '../api/useCampusVirtual'
import { useWaitMessage } from '../auth/codeFlow'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { List, ListItem, SectionTitle } from '../components/List'
import { Modal, ModalActions } from '../components/Modal'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { useDateTimeFormat } from '../i18n/format'
import { useCampusVirtualConnect } from './connectContext'

/**
 * Profile → Campus Virtual (CampusPulse-ro/web#83): whether it is connected, as whom and since
 * when; not connected (Connect); or expired (connect again). Disconnecting asks first and names
 * what stops working. Without UPT linked there's nothing to connect yet; a browser that can't
 * receive Campus Virtual's answer says where to connect instead.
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
  } else if (status.isError) {
    content = (
      <Banner
        tone="error"
        role="alert"
        action={
          <Button
            variant="text"
            size="sm"
            icon="refresh"
            loading={status.isFetching}
            onClick={() => void status.refetch()}
          >
            {t('campusVirtual.profile.retry')}
          </Button>
        }
      >
        {t('campusVirtual.profile.loadFailed')}
      </Banner>
    )
  } else if (status.fetchStatus === 'paused') {
    content = (
      <p className="m-0 px-1 text-body-m text-on-surface-variant">{t('saved.nothingYet')}</p>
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
            status.connectedAt
              ? t('campusVirtual.profile.connectedSince', {
                  date: format.date(Date.parse(status.connectedAt)),
                })
              : undefined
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
