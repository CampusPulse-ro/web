import { lazy, Suspense, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { Skeleton } from '../components/Skeleton'
import { activityViewLoader } from './activityViewLoader'

const Loaded = lazy(() => activityViewLoader().then((m) => ({ default: m.ActivityView })))

/**
 * The activity view, its code loaded on demand (handing in, course material and grades are only
 * needed once a panel opens; `warmPages` fetches it in idle time). Same props as `ActivityView`.
 */
export function ActivityView(props: ComponentProps<typeof Loaded>) {
  const { t } = useTranslation()
  return (
    <ErrorBoundary scope="panel">
      <Suspense
        fallback={
          <div
            role="status"
            aria-label={t('activity.loading')}
            className="flex flex-col gap-3 py-2"
          >
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-3 h-40 rounded-xl" />
          </div>
        }
      >
        <Loaded {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
