import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import {
  saveNotificationSettings,
  useNotificationSettings,
  type NotificationSettings as Settings,
} from '../api/useNotifications'
import { List, SectionTitle } from '../components/List'
import { LoadError, ListRowsSkeleton, NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { useSnackbar } from '../components/snackbarContext'
import { SwitchRow } from '../components/Switch'
import type { IconName } from '../components/Icon'

const KINDS: { key: keyof Settings; icon: IconName }[] = [
  { key: 'messages', icon: 'chat' },
  { key: 'grades', icon: 'grade' },
  { key: 'announcements', icon: 'campaign' },
  { key: 'campusVirtual', icon: 'notifications' },
  { key: 'reminders', icon: 'notificationsActive' },
]

/**
 * Profile → Notifications (`courses-ux/09` §9.4): which kinds are pushed to the student's phone
 * (`/me/notification-settings`); the inbox here keeps every kind. Said plainly: this browser
 * doesn't get pushes yet. A switch saves at once and goes back if the save fails.
 */
export function NotificationSettings() {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const settings = useNotificationSettings()
  const [saving, setSaving] = useState<keyof Settings | null>(null)
  const section = useRef<HTMLElement>(null)
  const { hash } = useLocation()
  const ready = settings.data !== undefined
  // Opened from the inbox's "Notification settings": here, once it has its height.
  useEffect(() => {
    if (hash === '#notifications' && ready) section.current?.scrollIntoView({ block: 'start' })
  }, [hash, ready])

  const toggle = async (key: keyof Settings, on: boolean) => {
    if (!settings.data) return
    setSaving(key)
    try {
      await saveNotificationSettings({ ...settings.data, [key]: on })
    } catch {
      snack(t('notif.settings.saveFailed'))
    } finally {
      setSaving(null)
    }
  }

  return (
    <section
      ref={section}
      aria-labelledby="notifications-title"
      id="notifications"
      className="scroll-mt-20"
    >
      <SectionTitle id="notifications-title">{t('notif.settings.title')}</SectionTitle>
      {waitingOffline(settings) ? (
        <NothingSaved />
      ) : settings.isPending ? (
        <ListRowsSkeleton label={t('notif.settings.loading')} rows={6} />
      ) : !settings.data ? (
        <LoadError onRetry={() => void settings.refetch()} retrying={settings.isFetching}>
          {t('notif.settings.loadFailed')}
        </LoadError>
      ) : (
        <List>
          {KINDS.map(({ key, icon }) => (
            <li key={key}>
              <SwitchRow
                // `reminders` came later (api #100): on until the student turns it off.
                checked={settings.data[key] ?? true}
                disabled={saving !== null}
                onChange={(on) => void toggle(key, on)}
                icon={icon}
                label={t(`notif.settings.${key}`)}
                supporting={t(`notif.settings.${key}Body`)}
              />
            </li>
          ))}
        </List>
      )}
      <p className="m-0 px-1 pt-3 text-body-s text-on-surface-variant">
        {t('notif.settings.where')}
      </p>
    </section>
  )
}
