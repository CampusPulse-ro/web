import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { CourseAvatar } from '../activities/CourseAvatar'
import { useCourseLooks } from '../activities/courseLook'
import {
  markNotificationsRead,
  useNotifications,
  type NotificationItem,
  type NotificationKind,
} from '../api/useNotifications'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Icon, type IconName } from '../components/Icon'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { campusDate, daysBetween, useMinute } from '../i18n/format'
import { useRelativeAgo } from '../activities/forum/ago'
import { useWorkspace } from '../workspace/context'
import { destinationOf } from './targets'

const KIND_ICON: Record<NotificationKind, IconName> = {
  message: 'chat',
  grade: 'grade',
  announcement: 'campaign',
  campusVirtual: 'notifications',
}

type Bucket = 'today' | 'week' | 'earlier'

/**
 * CampusPulse's inbox (`courses-ux/09` §9.2), in its own panel: new messages, grades,
 * announcements and Campus Virtual's own notifications the API found, newest first, in Today /
 * This week / Earlier (kept 90 days). An item opens what it is about in place and is marked read;
 * Mark all as read; the settings are in Profile.
 */
export function NotificationsView({ onLeave }: { onLeave?: () => void }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const ws = useWorkspace()
  const navigate = useNavigate()
  const now = useMinute()
  const ago = useRelativeAgo()
  const looks = useCourseLooks()
  const inbox = useNotifications()
  const [marking, setMarking] = useState(false)
  const items = useMemo(() => (inbox.data?.pages ?? []).flatMap((page) => page.items), [inbox.data])
  const unread = inbox.data?.pages[0]?.unread ?? items.filter((item) => !item.read).length
  const today = campusDate(now)
  const bucketOf = (item: NotificationItem): Bucket => {
    const days = daysBetween(campusDate(Date.parse(item.createdAt)), today)
    return days <= 0 ? 'today' : days < 7 ? 'week' : 'earlier'
  }

  const open = (item: NotificationItem, from: HTMLElement) => {
    if (!item.read) void markNotificationsRead({ ids: [item.id] }).catch(() => undefined)
    const destination = destinationOf(item.target)
    if (!destination) return
    if (destination.kind === 'panel') ws.open(destination.ref, from)
    else if (destination.kind === 'page') {
      onLeave?.()
      navigate(destination.path)
    } else window.open(destination.url, '_blank', 'noopener,noreferrer')
  }

  if (inbox.isPending)
    return (
      <div role="status" aria-label={t('notif.loading')} className="flex flex-col gap-0.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-18 rounded-xs" />
        ))}
      </div>
    )
  if (!inbox.data)
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="m-0 text-body-l text-on-surface-variant">{t('notif.failed')}</p>
        <Button variant="tonal" icon="refresh" onClick={() => void inbox.refetch()}>
          {t('notif.tryAgain')}
        </Button>
      </div>
    )

  return (
    <div className="flex flex-col gap-3">
      <SavedDataNotice query={inbox} />
      {items.length === 0 ? (
        <EmptyState icon="notifications" title={t('notif.empty.title')}>
          {t('notif.empty.body')}
        </EmptyState>
      ) : (
        (['today', 'week', 'earlier'] as Bucket[]).map((bucket) => {
          const group = items.filter((item) => bucketOf(item) === bucket)
          if (group.length === 0) return null
          return (
            <section key={bucket} aria-labelledby={`notif-${bucket}`}>
              <h3 id={`notif-${bucket}`} className="cp-section-title pt-2">
                {t(`news.${bucket}`)}
              </h3>
              <ul className="cp-list">
                {group.map((item) => {
                  const course =
                    item.courseId !== null
                      ? looks({ id: item.courseId, shortName: '', fullName: '' })
                      : null
                  const when = ago(Date.parse(item.createdAt), now)
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="cp-item cp-item--three cp-state w-full items-start py-3 text-left"
                        aria-label={[
                          item.title,
                          item.body || (item.kind === 'message' ? t('notif.newMessage') : null),
                          item.read ? null : t('notif.unread'),
                          when,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                        onClick={(event) => open(item, event.currentTarget)}
                      >
                        <span className="cp-item-lead pt-0.5" aria-hidden="true">
                          {course && item.kind !== 'message' ? (
                            <CourseAvatar look={course} icon={KIND_ICON[item.kind]} />
                          ) : (
                            <span className="grid size-10 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
                              <Icon name={KIND_ICON[item.kind]} size={20} />
                            </span>
                          )}
                        </span>
                        <span className="cp-item-body gap-0.5" aria-hidden="true">
                          <span
                            className={`flex items-start gap-1.5 text-body-l ${item.read ? '' : 'font-semibold'}`}
                          >
                            {!item.read && (
                              <span className="mt-2 size-2 flex-none rounded-full bg-primary" />
                            )}
                            <span className="line-clamp-2">{item.title}</span>
                          </span>
                          {(item.body || item.kind === 'message') && (
                            <span className="line-clamp-2 text-body-m text-on-surface-variant">
                              {/* The API never keeps a message's text: say what it is. */}
                              {item.body || t('notif.newMessage')}
                            </span>
                          )}
                        </span>
                        <span
                          className="cp-item-trail text-label-m text-on-surface-variant tabular-nums"
                          aria-hidden="true"
                        >
                          {when}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })
      )}
      {inbox.hasNextPage && (
        <Button
          variant="text"
          className="self-start"
          loading={inbox.isFetchingNextPage}
          onClick={() => void inbox.fetchNextPage()}
        >
          {t('notif.showMore')}
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {unread > 0 && (
          <Button
            variant="text"
            icon="doneAll"
            className="-ml-3"
            loading={marking}
            onClick={async () => {
              setMarking(true)
              try {
                await markNotificationsRead({ all: true })
                snack(t('notif.markedRead'))
              } catch {
                snack(t('notif.markFailed'))
              } finally {
                setMarking(false)
              }
            }}
          >
            {t('notif.markAll')}
          </Button>
        )}
        <span className="flex-1" />
        <Link
          to="/profile#notifications"
          className="cp-link flex items-center gap-1 text-label-l"
          onClick={onLeave}
        >
          <Icon name="notifications" size={18} />
          {t('notif.settingsLink')}
        </Link>
      </div>
    </div>
  )
}
