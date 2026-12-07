import { useTranslation } from 'react-i18next'
import { notificationsRef } from '../activities/refs'
import { Badge } from '../components/Badge'
import { Icon } from '../components/Icon'
import { useWorkspace } from '../workspace/context'
import { useNotificationCount } from './count'

/**
 * The bell (`courses-ux/09` §9.2): opens the notifications panel. `rail`: an item of the
 * navigation rail, above Profile; otherwise an icon button in the phone's top app bar, beside the
 * account avatar. Named with its count ("Notifications, 3 unread").
 */
export function NotificationBell({ rail = false }: { rail?: boolean }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const count = useNotificationCount()
  const label = count ? t('notif.bellUnread', { count }) : t('notif.title')
  if (rail)
    return (
      <button
        type="button"
        className="cp-nav-item"
        aria-label={label}
        data-panel-origin={notificationsRef}
        onClick={(event) => ws.open(notificationsRef, event.currentTarget)}
      >
        <span className="cp-nav-ind">
          <Icon name={count ? 'notificationsFill' : 'notifications'} />
          <Badge count={count} />
        </span>
        <span className="cp-nav-label text-label-m" aria-hidden="true">
          {t('notif.short')}
        </span>
      </button>
    )
  return (
    <button
      type="button"
      className="cp-icon-btn cp-state relative"
      aria-label={label}
      data-panel-origin={notificationsRef}
      onClick={(event) => ws.open(notificationsRef, event.currentTarget)}
    >
      <Icon name={count ? 'notificationsFill' : 'notifications'} />
      <Badge count={count} className="ml-0.5" />
    </button>
  )
}
