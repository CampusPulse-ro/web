import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  markAnnouncementsRead,
  useCvAnnouncements,
  type CvAnnouncement,
} from '../../api/useCvForums'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { radioKeyDown } from '../../components/radioKeys'
import { ListRowsSkeleton, NothingSaved } from '../../components/LoadStates'
import { waitingOffline } from '../../api/queryState'
import { useSnackbar } from '../../components/snackbarContext'
import { campusDate, daysBetween, useMinute } from '../../i18n/format'
import { CourseAvatar } from '../CourseAvatar'
import { useCourseLooks } from '../courseLook'
import { CvNotice } from '../CvNotice'
import { useWorkspace } from '../../workspace/context'
import { cmRef } from '../refs'
import { useRelativeAgo } from './ago'
import { DiscussionView } from './DiscussionView'
import { hasOlder } from './older'

type Bucket = 'today' | 'week' | 'earlier'

/**
 * The announcements of every course in one place (`courses-ux/07` §7.5), newest first, or one
 * course's: filter chips by course (those with posts), "N new", today / this week / earlier. A
 * post opens its discussion right here. Mark all as read, when something is new.
 */
export function NewsView({ courseId }: { courseId: number | null }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const now = useMinute()
  const ago = useRelativeAgo()
  const looks = useCourseLooks()
  const [course, setCourse] = useState<number | null>(courseId)
  const feed = useCvAnnouncements(course)
  const all = useCvAnnouncements(null, courseId === null)
  const [open, setOpen] = useState<CvAnnouncement | null>(null)
  const [marking, setMarking] = useState(false)

  if (open)
    return (
      <DiscussionView
        id={open.discussionId}
        courseId={open.courseId}
        backLabel={t('news.back')}
        onBack={() => setOpen(null)}
      />
    )

  const data = feed.data
  const problem = cvProblemOf(feed.error)
  const items = data?.items ?? []
  const newCount = items.filter((item) => item.isNew).length
  const today = campusDate(now)
  const bucketOf = (item: CvAnnouncement): Bucket => {
    if (!item.postedAt) return 'earlier'
    const days = daysBetween(campusDate(Date.parse(item.postedAt)), today)
    return days === 0 ? 'today' : days < 7 ? 'week' : 'earlier'
  }
  const chips = (courseId === null ? (all.data?.courses ?? []) : []).filter((c) => c)

  return (
    <div className="flex flex-col gap-3">
      {chips.length > 1 && (
        <div
          role="radiogroup"
          aria-label={t('news.filter')}
          className="-mx-1 flex [scrollbar-width:none] gap-2 overflow-x-auto px-1 py-1"
          onKeyDown={radioKeyDown}
        >
          {[null, ...chips.map((c) => c.courseId)].map((id) => {
            const info = chips.find((c) => c.courseId === id)
            const on = course === id
            return (
              <button
                key={id ?? 'all'}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                className="cp-chip cp-chip--filter cp-state"
                onClick={() => setCourse(id)}
              >
                {on && <Icon name="check" size={18} />}
                {info
                  ? looks({ id: info.courseId, shortName: info.shortName, fullName: info.fullName })
                      ?.short
                  : t('news.all')}
                {info && info.newCount > 0 && (
                  <span className="text-primary tabular-nums">{info.newCount}</span>
                )}
              </button>
            )
          })}
        </div>
      )}
      {problem && (
        <CvNotice
          problem={problem}
          context="announcements"
          savedAt={data ? feed.dataUpdatedAt : null}
          onRetry={() => void feed.refetch()}
          retrying={feed.isFetching}
        />
      )}
      {waitingOffline(feed) ? (
        <NothingSaved />
      ) : feed.isPending ? (
        <ListRowsSkeleton label={t('news.loading')} rows={5} />
      ) : items.length === 0 ? (
        // With a problem its notice says why there's nothing: not "No announcements yet".
        problem ? null : (
          <p className="m-0 text-body-l text-on-surface-variant">{t('news.empty')}</p>
        )
      ) : (
        (['today', 'week', 'earlier'] as Bucket[]).map((bucket) => {
          const group = items.filter((item) => bucketOf(item) === bucket)
          if (group.length === 0) return null
          return (
            <section key={bucket} aria-labelledby={`news-${bucket}`}>
              <h3 id={`news-${bucket}`} className="cp-section-title pt-2">
                {t(`news.${bucket}`)}
              </h3>
              <ul className="cp-list">
                {group.map((item) => (
                  <li key={item.discussionId}>
                    <button
                      type="button"
                      className="cp-item cp-item--three cp-state w-full items-start py-3 text-left"
                      onClick={() => setOpen(item)}
                    >
                      <span className="cp-item-lead pt-0.5">
                        <CourseAvatar
                          look={looks({
                            id: item.courseId,
                            shortName: '',
                            fullName: item.courseName,
                          })}
                        />
                      </span>
                      <span className="cp-item-body gap-0.5">
                        <span
                          className={`flex items-center gap-1.5 text-body-l ${item.isNew ? 'font-semibold' : ''}`}
                        >
                          {item.isNew && (
                            <span
                              aria-hidden="true"
                              className="size-2 flex-none rounded-full bg-primary"
                            />
                          )}
                          {item.isNew && <span className="sr-only">{t('course.new')}</span>}
                          {item.pinned && (
                            <Icon name="pushPin" size={16} className="flex-none text-primary" />
                          )}
                          <span className="line-clamp-2">{item.subject}</span>
                        </span>
                        <span className="line-clamp-2 text-body-m text-on-surface-variant">
                          {t('news.excerpt', { author: item.authorName, text: item.excerpt })}
                        </span>
                      </span>
                      <span className="cp-item-trail text-body-s text-on-surface-variant tabular-nums">
                        {item.postedAt ? ago(Date.parse(item.postedAt), now) : ''}
                        {item.hasAttachments && <Icon name="attachFile" size={16} />}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })
      )}
      {data && items.length > 0 && hasOlder(data) && (
        <Older forumCmid={course === null ? null : items[0].forumCmid} />
      )}
      {newCount > 0 && (
        <Button
          variant="text"
          icon="doneAll"
          className="-ml-3 self-start"
          loading={marking}
          onClick={async () => {
            setMarking(true)
            try {
              await markAnnouncementsRead(course)
              snack(t('news.markedRead'))
            } catch {
              snack(t('news.markFailed'))
            } finally {
              setMarking(false)
            }
          }}
        >
          {t('news.markAllRead')}
        </Button>
      )}
    </div>
  )
}

/** The list ends, and there are older ones: in one course's announcements forum (`forumCmid`), which opens
 * in place with all of them; of several courses, on Campus Virtual. */
function Older({ forumCmid }: { forumCmid: number | null }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  if (forumCmid === null)
    return <p className="m-0 px-1 text-body-m text-on-surface-variant">{t('news.older')}</p>
  return (
    <Button
      variant="text"
      icon="history"
      className="-ml-3 self-start"
      onClick={(event) => ws.open(cmRef(forumCmid), event.currentTarget)}
    >
      {t('news.showOlder')}
    </Button>
  )
}
