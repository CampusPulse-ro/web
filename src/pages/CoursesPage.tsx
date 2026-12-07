import { useTranslation } from 'react-i18next'
import { useCampusVirtual } from '../api/useCampusVirtual'
import { useAuth } from '../auth'
import { CampusVirtualNotice } from '../campusVirtual/CampusVirtualNotice'
import { AccountButton } from '../components/AccountButton'
import { EmptyState } from '../components/EmptyState'
import { TopAppBar } from '../components/TopAppBar'
import { useWindowClass } from '../design/media'

/**
 * The student's Campus Virtual courses. Connecting Campus Virtual works (#83): the banner above
 * says what's missing (UPT, the connection, an expired one). The courses themselves come with
 * their own issue; until then the page says so.
 */
export function CoursesPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const { user } = useAuth()
  const campusVirtual = useCampusVirtual(user?.uptLinked ?? false)
  const connected = campusVirtual.data?.status === 'connected'

  return (
    <div className={compact ? '' : 'flex min-h-dvh flex-col px-6'}>
      <title>{t('pageTitle', { page: t('nav.courses') })}</title>
      <TopAppBar
        large={compact}
        title={t('courses.title')}
        actions={compact ? <AccountButton /> : undefined}
      />
      {user && (
        <div className={compact ? 'px-4' : 'mx-auto w-full max-w-180 px-4'}>
          <CampusVirtualNotice
            user={user}
            linkUpt={t('courses.campusVirtual.linkUpt')}
            connect={t('courses.campusVirtual.connect')}
          />
        </div>
      )}
      <div className={compact ? '' : 'flex flex-1 items-center justify-center pb-16'}>
        <EmptyState icon="menuBook" shape="cookie9" title={t('courses.comingTitle')}>
          {connected ? t('courses.comingBodyConnected') : t('courses.comingBody')}
        </EmptyState>
      </div>
    </div>
  )
}
