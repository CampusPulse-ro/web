import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { dueSoon } from '../activities/items'
import { useDueItems } from '../activities/useDueItems'
import { DueRows } from './DueRows'
import { SectionTitle } from './List'

/**
 * Today's "Due soon": three deadlines that aren't done, the student's own and Campus Virtual's: the
 * latest overdue one, then what comes next (`dueSoon`). Each opens in place (a panel, or a screen
 * on the phone), with a way to all of them.
 */
export function DueSoon() {
  const { t } = useTranslation()
  const due = useDueItems()
  const next = dueSoon(due.items, due.now)
  return (
    <section aria-labelledby="due-soon">
      <div className="flex items-end justify-between gap-3">
        <SectionTitle id="due-soon">
          {next.length > 0 && next.every((item) => item.dueAt < due.now)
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
      <DueRows due={due} items={next} nothing={t('today.nothingDue')} />
    </section>
  )
}
