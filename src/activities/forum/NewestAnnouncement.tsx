import { useTranslation } from 'react-i18next'
import { useCvAnnouncements } from '../../api/useCvForums'
import { useAuth } from '../../auth'
import { Icon } from '../../components/Icon'
import { SectionTitle } from '../../components/List'
import { useMinute } from '../../i18n/format'
import { useWorkspace } from '../../workspace/context'
import { CourseAvatar } from '../CourseAvatar'
import { useCourseLooks } from '../courseLook'
import { discussionRef, newsRef } from '../refs'
import { useRelativeAgo } from './ago'

/**
 * Today's newest unread announcement (`courses-ux/07` §7.5: "Today could show the newest unread
 * announcement"): one row like the feed's, opening the discussion; "N more new" opens the feed.
 * Nothing at all when there's nothing unread, Campus Virtual isn't linked, or it can't be read
 * (the feed and the course pages say why).
 */
export function NewestAnnouncement() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const ws = useWorkspace()
  const now = useMinute()
  const ago = useRelativeAgo()
  const looks = useCourseLooks()
  const linked = user?.uptLinked ?? false
  const feed = useCvAnnouncements(null, linked)
  const unread = (feed.data?.items ?? []).filter((item) => item.isNew)
  const newest = unread[0]
  if (!linked || !newest) return null
  const more = unread.length - 1

  return (
    <section aria-labelledby="today-announcement">
      <div className="flex items-end justify-between gap-3">
        <SectionTitle id="today-announcement">{t('today.newAnnouncement')}</SectionTitle>
        <button
          type="button"
          data-panel-origin={newsRef()}
          className="mb-1 rounded-full px-1 py-1 text-label-l text-primary hover:underline"
          onClick={(event) => ws.open(newsRef(), event.currentTarget)}
        >
          {more > 0 ? t('today.moreAnnouncements', { count: more }) : t('today.allAnnouncements')}
        </button>
      </div>
      <button
        type="button"
        data-panel-origin={discussionRef(newest.discussionId)}
        className="cp-item cp-item--three cp-state w-full items-start rounded-lg py-3 text-left"
        onClick={(event) => ws.open(discussionRef(newest.discussionId), event.currentTarget)}
      >
        <span className="cp-item-lead pt-0.5">
          <CourseAvatar
            look={looks({ id: newest.courseId, shortName: '', fullName: newest.courseName })}
          />
        </span>
        <span className="cp-item-body gap-0.5">
          <span className="flex items-center gap-1.5 text-body-l font-semibold">
            <span aria-hidden="true" className="size-2 flex-none rounded-full bg-primary" />
            <span className="sr-only">{t('course.new')}</span>
            <span className="line-clamp-2">{newest.subject}</span>
          </span>
          <span className="line-clamp-2 text-body-m text-on-surface-variant">
            {t('news.excerpt', { author: newest.authorName, text: newest.excerpt })}
          </span>
          <span className="text-body-s text-on-surface-variant">{newest.courseName}</span>
        </span>
        <span className="cp-item-trail text-body-s text-on-surface-variant tabular-nums">
          {newest.postedAt ? ago(Date.parse(newest.postedAt), now) : ''}
          {newest.hasAttachments && <Icon name="attachFile" size={16} />}
        </span>
      </button>
    </section>
  )
}
