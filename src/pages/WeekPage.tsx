import { useTranslation } from 'react-i18next'
import { AccountButton } from '../components/AccountButton'
import { EmptyState } from '../components/EmptyState'
import { TopAppBar } from '../components/TopAppBar'
import { useWindowClass } from '../design/media'

/** The week, as a calendar or an agenda: built with timetable setup (#32, #33). Until then it says so. */
export function WeekPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  return (
    <div className={compact ? '' : 'flex min-h-dvh flex-col px-6'}>
      <title>{t('pageTitle', { page: t('nav.week') })}</title>
      <TopAppBar
        large={compact}
        title={t('week.title')}
        actions={compact ? <AccountButton /> : undefined}
      />
      <div className={compact ? '' : 'flex flex-1 items-center justify-center pb-16'}>
        <EmptyState icon="calendarViewWeek" shape="softBurst" title={t('week.comingTitle')}>
          {t('week.comingBody')}
        </EmptyState>
      </div>
    </div>
  )
}
