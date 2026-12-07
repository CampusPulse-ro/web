import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useCourseLooks } from '../activities/courseLook'
import { CvDeadlineRow } from '../activities/CvDeadlineRow'
import { rememberActivity } from '../activities/hints'
import { mergeDue, type DueItem } from '../activities/items'
import { activityUrl } from '../activities/links'
import { cvProblemOf, useCvDeadlines } from '../api/useCampusVirtualActivities'
import { useDeadlines } from '../api/useDeadlines'
import { useAuth } from '../auth'
import { useMinute } from '../i18n/format'
import { useWorkspace } from '../workspace/context'
import { Button } from './Button'
import { DeadlineRow } from './DeadlineRow'
import { List, SectionTitle } from './List'
import { Skeleton } from './Skeleton'

/**
 * Today's "Due soon": the next three deadlines that aren't done, the student's own and Campus
 * Virtual's (overdue ones first), each opening in place (a panel, or a screen on the phone), and
 * a way to all of them.
 */
export function DueSoon() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const ws = useWorkspace()
  const looks = useCourseLooks()
  const deadlines = useDeadlines()
  const cv = useCvDeadlines(user?.uptLinked ?? false)
  const now = useMinute()
  const cvUsable = (user?.uptLinked ?? false) && cvProblemOf(cv.error) !== 'notConnected'
  const next = mergeDue(deadlines.data, cvUsable ? cv.data : undefined)
    .filter((item) => !item.done)
    .slice(0, 3)

  const open = (item: DueItem, from: HTMLElement) => {
    if (item.source === 'cv') {
      rememberActivity(item.deadline)
      if (!item.ref) {
        const url = activityUrl({
          module: item.deadline.module,
          cmid: item.deadline.cmid,
          link: item.deadline.url,
          courseId: item.deadline.course?.id,
        })
        if (url) window.open(url, '_blank', 'noopener,noreferrer')
        return
      }
    }
    if (item.ref) ws.open(item.ref, from)
  }

  return (
    <section aria-labelledby="due-soon">
      <div className="flex items-end justify-between gap-3">
        <SectionTitle id="due-soon">{t('today.dueSoon')}</SectionTitle>
        <Link
          to="/deadlines"
          className="mb-1 rounded-full px-1 py-1 text-label-l text-primary no-underline hover:underline"
        >
          {t('today.allDeadlines')}
        </Link>
      </div>
      {deadlines.isPending ? (
        deadlines.fetchStatus === 'paused' ? (
          <p className="m-0 px-1 text-body-m text-on-surface-variant">{t('saved.nothingYet')}</p>
        ) : (
          <div role="status" aria-label={t('deadlines.loading')}>
            <Skeleton className="h-18 rounded-lg-inc" />
          </div>
        )
      ) : deadlines.isError && !deadlines.data ? (
        <div className="flex flex-wrap items-center gap-2 px-1 text-body-m text-on-surface-variant">
          <span>{t('deadlines.loadFailed')}</span>
          <Button
            variant="text"
            size="sm"
            icon="refresh"
            loading={deadlines.isFetching}
            onClick={() => void deadlines.refetch()}
          >
            {t('deadlines.retry')}
          </Button>
        </div>
      ) : next.length === 0 ? (
        <p className="m-0 px-1 text-body-m text-on-surface-variant">{t('today.nothingDue')}</p>
      ) : (
        <List>
          {next.map((item) => (
            <li key={item.key}>
              {item.source === 'cv' ? (
                <CvDeadlineRow
                  item={item}
                  look={looks(item.deadline.course)}
                  now={now}
                  onOpen={(from) => open(item, from)}
                />
              ) : (
                <DeadlineRow
                  deadline={item.deadline}
                  now={now}
                  onOpen={(from) => open(item, from)}
                />
              )}
            </li>
          ))}
        </List>
      )}
    </section>
  )
}
