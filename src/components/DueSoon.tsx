import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useCourseLooks } from '../activities/courseLook'
import { CvDeadlineRow } from '../activities/CvDeadlineRow'
import { rememberActivity } from '../activities/hints'
import { dueSoon, type DueItem } from '../activities/items'
import { useDueItems } from '../activities/useDueItems'
import { activityUrl } from '../activities/links'
import { useWorkspace } from '../workspace/context'
import { CvNotice } from '../activities/CvNotice'
import { waitingOffline } from '../api/queryState'
import { DeadlineRow } from './DeadlineRow'
import { List, SectionTitle } from './List'
import { LoadError, NothingSaved } from './LoadStates'
import { Skeleton } from './Skeleton'
import { openOutside } from '../addresses'

/**
 * Today's "Due soon": three deadlines that aren't done, the student's own and Campus Virtual's: the
 * latest overdue one, then what comes next (`dueSoon`). Each opens in place (a panel, or a screen
 * on the phone), with a way to all of them.
 */
export function DueSoon() {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const looks = useCourseLooks()
  const { items, own: deadlines, cv, cvProblem, now } = useDueItems()
  // Campus Virtual's part, while it isn't in yet: never "Nothing due" before it is (#115).
  const cvWaiting =
    cvProblem !== 'notLinked' && cvProblem !== 'notConnected' && cv.isPending && !cv.data
  const cvFailed =
    cvProblem !== 'notLinked' && cvProblem !== 'notConnected' && cv.isError && !cv.data
  const next = dueSoon(items, now)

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
        if (url) openOutside(url)
        return
      }
    }
    if (item.ref) ws.open(item.ref, from)
  }

  return (
    <section aria-labelledby="due-soon">
      <div className="flex items-end justify-between gap-3">
        <SectionTitle id="due-soon">
          {next.length > 0 && next.every((item) => item.dueAt < now)
            ? t('today.late')
            : t('today.dueSoon')}
        </SectionTitle>
        <Link
          to="/deadlines"
          className="mb-1 rounded-full px-1 py-1 text-label-l text-primary no-underline hover:underline"
        >
          {t('today.allDeadlines')}
        </Link>
      </div>
      {cvFailed && cvProblem && (
        <CvNotice
          problem={cvProblem}
          context="deadlines"
          className="mb-2"
          onRetry={() => void cv.refetch()}
          retrying={cv.isFetching}
        />
      )}
      {waitingOffline(deadlines) ||
      (next.length === 0 && cvWaiting && cv.fetchStatus === 'paused') ? (
        <NothingSaved />
      ) : deadlines.isPending || (next.length === 0 && cvWaiting) ? (
        <div role="status" aria-label={t('deadlines.loading')}>
          <Skeleton className="h-18 rounded-lg-inc" />
        </div>
      ) : deadlines.isError && !deadlines.data ? (
        <LoadError onRetry={() => void deadlines.refetch()} retrying={deadlines.isFetching}>
          {t('deadlines.loadFailed')}
        </LoadError>
      ) : next.length === 0 ? (
        cvFailed ? null : (
          <p className="m-0 px-1 text-body-m text-on-surface-variant">{t('today.nothingDue')}</p>
        )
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
