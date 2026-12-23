import { useTranslation } from 'react-i18next'
import { useCampusVirtual } from '../api/useCampusVirtual'
import type { CvWatchKind } from '../api/useCvWatches'
import { useNotificationSettings } from '../api/useNotifications'
import { IconButton } from '../components/IconButton'
import { SwitchRow } from '../components/Switch'
import { useDateTimeFormat } from '../i18n/format'
import { useRemind } from './remind'

/** The reminder comes from Campus Virtual's own data: past the end of the student's access it can't,
 * unless they connect again before. What to say then; null: it can come. */
function useAccessEndsBefore(opensAt: number | null): string | null {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const expiresAt = useCampusVirtual(opensAt !== null).data?.expiresAt
  if (!expiresAt || opensAt === null || opensAt < Date.parse(expiresAt)) return null
  return t('remind.accessEnds', { date: format.date(Date.parse(expiresAt)) })
}

/**
 * "Remind me" in an activity's panel while it hasn't opened (`courses-ux/06` §6.2, `09` §9.1): a
 * quiz 10 minutes before and when it opens, a sign-up when it opens. It says where the reminder
 * comes, and when the phone's reminders are off in Profile.
 */
export function RemindSwitch({
  cmid,
  kind,
  watched,
  opensAt,
  onOpen,
  className,
}: {
  cmid: number
  kind: CvWatchKind
  /** From the activity's read (`watched`). */
  watched: boolean
  /** When it opens (ms). */
  opensAt: number | null
  onOpen?: () => void
  /** Pulls the row out to its container's edges (the item has its own padding). */
  className?: string
}) {
  const { t } = useTranslation()
  const remind = useRemind(cmid, kind, watched, onOpen)
  const settings = useNotificationSettings()
  const pushOff = settings.data?.reminders === false
  const accessEnds = useAccessEndsBefore(remind.on ? opensAt : null)
  return (
    <div className={className}>
      <SwitchRow
        checked={remind.on}
        onChange={(on) => void remind.set(on)}
        icon="notificationsActive"
        label={kind === 'quizOpens' ? t('remind.quiz') : t('remind.signup')}
        supporting={accessEnds ?? (pushOff ? t('remind.pushOff') : t('remind.where'))}
      />
    </div>
  )
}

/** The bell beside a list row that opens later (a course's sign-ups card): pressed = watched. */
export function RemindToggle({
  cmid,
  kind,
  name,
  watched,
  opensAt,
}: {
  cmid: number
  kind: CvWatchKind
  name: string
  watched: boolean
  /** When it opens (ms). */
  opensAt: number | null
}) {
  const { t } = useTranslation()
  const remind = useRemind(cmid, kind, watched)
  const accessEnds = useAccessEndsBefore(opensAt)
  return (
    <IconButton
      icon={remind.on ? 'notificationsActive' : 'notifications'}
      label={t('remind.toggle', { name })}
      aria-pressed={remind.on}
      aria-busy={remind.busy || undefined}
      className={remind.on ? 'text-primary' : 'text-on-surface-variant'}
      onClick={() =>
        void remind.set(!remind.on, {
          on: accessEnds ?? t('remind.onSnack', { name }),
          off: t('remind.offSnack', { name }),
        })
      }
    />
  )
}
