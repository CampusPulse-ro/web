import { useTranslation } from 'react-i18next'
import { useRelativeAgo } from '../activities/forum/ago'
import { newsRef } from '../activities/refs'
import { useCvAnnouncements } from '../api/useCvForums'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { useMinute } from '../i18n/format'
import { useWorkspace } from '../workspace/context'

/**
 * Courses' Announcements button (`courses-ux/01`): every course's announcements in one panel, with
 * how many are new. Shown once there is at least one.
 */
export function AnnouncementsChip({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const feed = useCvAnnouncements(null, enabled)
  if (!feed.data || feed.data.items.length === 0) return null
  const fresh = feed.data.courses.reduce((sum, course) => sum + course.newCount, 0)
  return (
    <Button
      variant="tonal"
      icon="campaign"
      className="mb-3 self-start"
      data-panel-origin={newsRef()}
      onClick={(event) => ws.open(newsRef(), event.currentTarget)}
    >
      {t('news.title')}
      {fresh > 0 && <span className="tabular-nums">{t('news.newCount', { count: fresh })}</span>}
    </Button>
  )
}

/**
 * A course's announcements row (`courses-ux/02` §2.6): above the parts, "Announcements" with how
 * many are new and the newest subject; it opens the course's announcements.
 */
export function AnnouncementsRow({ courseId, enabled }: { courseId: number; enabled: boolean }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const now = useMinute()
  const ago = useRelativeAgo()
  const feed = useCvAnnouncements(courseId, enabled)
  const items = feed.data?.items ?? []
  if (items.length === 0) return null
  const fresh = items.filter((item) => item.isNew)
  const newest = fresh[0] ?? items[0]
  const ref = newsRef(courseId)
  return (
    <button
      type="button"
      data-panel-origin={ref}
      onClick={(event) => ws.open(ref, event.currentTarget)}
      className="cp-state flex items-center gap-3 rounded-lg-inc bg-surface-container px-4 py-3 text-left"
    >
      <Icon name="campaign" className="flex-none text-primary" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-title-s">
          {t('news.title')}
          {fresh.length > 0 && (
            <span className="ml-2 text-primary tabular-nums">
              {t('news.newCount', { count: fresh.length })}
            </span>
          )}
        </span>
        <span className="truncate text-body-m text-on-surface-variant">
          {newest.postedAt
            ? t('news.rowLine', {
                subject: newest.subject,
                when: ago(Date.parse(newest.postedAt), now),
              })
            : newest.subject}
        </span>
      </span>
      <Icon name="chevronRight" className="flex-none text-on-surface-variant" />
    </button>
  )
}
