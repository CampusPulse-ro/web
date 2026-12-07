import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useDeadlines } from '../api/useDeadlines'
import { useMinute } from '../i18n/format'
import { Button } from './Button'
import { DeadlineRow } from './DeadlineRow'
import { List, SectionTitle } from './List'
import { Skeleton } from './Skeleton'

/**
 * Today's "Due soon": the student's next three deadlines that aren't done (overdue ones first),
 * each opening the Deadlines page, and a way to all of them.
 */
export function DueSoon({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation()
  const deadlines = useDeadlines()
  const now = useMinute()
  const next = (deadlines.data ?? [])
    .filter((item) => !item.done)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
    .slice(0, 3)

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
            <li key={item.id}>
              <DeadlineRow deadline={item} now={now} onOpen={onOpen} />
            </li>
          ))}
        </List>
      )}
    </section>
  )
}
