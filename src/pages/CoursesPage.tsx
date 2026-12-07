import { useTranslation } from 'react-i18next'
import { AccountButton } from '../components/AccountButton'
import { EmptyState } from '../components/EmptyState'
import { TopAppBar } from '../components/TopAppBar'
import { useWindowClass } from '../design/media'

/**
 * The student's Campus Virtual courses: they need CampusPulse's server to read Campus Virtual
 * (api #86). Until then it says so.
 */
export function CoursesPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  return (
    <div className={compact ? '' : 'flex min-h-dvh flex-col px-6'}>
      <title>{t('pageTitle', { page: t('nav.courses') })}</title>
      <TopAppBar
        large={compact}
        title={t('courses.title')}
        actions={compact ? <AccountButton /> : undefined}
      />
      <div className={compact ? '' : 'flex flex-1 items-center justify-center pb-16'}>
        <EmptyState icon="menuBook" shape="cookie9" title={t('courses.comingTitle')}>
          {t('courses.comingBody')}
        </EmptyState>
      </div>
    </div>
  )
}
