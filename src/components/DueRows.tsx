import { useTranslation } from 'react-i18next'
import { useCourseLooks } from '../activities/courseLook'
import { CvDeadlineRow } from '../activities/CvDeadlineRow'
import { CvNotice } from '../activities/CvNotice'
import type { Emptiness } from '../activities/howRead'
import type { DueItem } from '../activities/items'
import type { useDueItems } from '../activities/useDueItems'
import { useOpenDue } from '../activities/useOpenDue'
import { DeadlineRow } from './DeadlineRow'
import { List } from './List'
import { LoadError, NothingSaved } from './LoadStates'
import { Skeleton } from './Skeleton'

/**
 * Rows of what is due, of the student's own deadlines and Campus Virtual's (`due`), on Today and Week.
 * `nothing` is said only when both were read just now: otherwise what there is, from when, and why it
 * isn't newer. (Deadlines, a page of its own, does the same.)
 */
export function DueRows({
  due: { own, cv, cvProblem, empty, now },
  items,
  nothing,
}: {
  due: ReturnType<typeof useDueItems>
  /** The ones to show. */
  items: DueItem[]
  nothing: string
}) {
  const { t } = useTranslation()
  const looks = useCourseLooks()
  const open = useOpenDue()
  const isPaused = (own.isPending ? own : cv).fetchStatus === 'paused'

  return (
    <>
      {/* Without a UPT account it isn't a problem here: the words below say it. */}
      {cvProblem && cvProblem !== 'notLinked' && (
        <CvNotice
          problem={cvProblem}
          context="deadlines"
          savedAt={cv.data ? cv.dataUpdatedAt : null}
          className="mb-2"
          onRetry={() => void cv.refetch()}
          retrying={cv.isFetching}
        />
      )}
      {own.isError && !own.data && (
        <LoadError className="mb-2" onRetry={() => void own.refetch()} retrying={own.isFetching}>
          {t('deadlines.loadFailed')}
        </LoadError>
      )}
      {items.length > 0 ? (
        <List>
          {items.map((item) => (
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
      ) : empty === 'waiting' ? (
        isPaused ? (
          <NothingSaved />
        ) : (
          <div role="status" aria-label={t('deadlines.loading')}>
            <Skeleton className="h-18 rounded-lg-inc" />
          </div>
        )
      ) : (
        <NothingDue empty={empty}>{nothing}</NothingDue>
      )}
    </>
  )
}

/** No deadline to show, and how much that says. `children`: when there is nothing. */
export function NothingDue({ empty, children }: { empty: Emptiness; children: string }) {
  const { t } = useTranslation()
  if (empty === 'waiting' || empty === 'unknown') return null
  const words = {
    nothing: children,
    saved: t('deadlines.nothingSaved'),
    own: t('deadlines.nothingOwn'),
    unlinked: `${t('deadlines.nothingOwn')} ${t('cvState.notLinked.deadlines')}`,
  }
  return <p className="m-0 px-1 text-body-m text-on-surface-variant">{words[empty]}</p>
}
