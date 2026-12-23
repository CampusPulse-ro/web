import { lazy, Suspense, useState, type ComponentProps, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { Skeleton } from '../components/Skeleton'
import { activityViewLoader, activityViewNow } from './activityViewLoader'

const Loaded = lazy(() => activityViewLoader().then((m) => ({ default: m.ActivityView })))

/**
 * The activity view, its code loaded on demand (handing in, course material and grades are only
 * needed once a panel opens; `warmPages` fetches it in idle time). Same props as `ActivityView`,
 * and `known`: what the frame can already say (when it's due), shown while the code comes.
 */
export function ActivityView({
  known,
  ...props
}: ComponentProps<typeof Loaded> & { known?: ReactNode }) {
  const { t } = useTranslation()
  const [View] = useState(() => activityViewNow() ?? Loaded)
  return (
    <ErrorBoundary scope="panel">
      <Suspense
        fallback={
          <div
            role="status"
            aria-label={t('activity.loading')}
            className={known ? 'flex flex-col gap-4' : 'flex flex-col gap-3 py-2'}
          >
            {known ?? (
              <>
                <Skeleton className="h-8 w-3/4" />
                <Skeleton className="h-5 w-40" />
              </>
            )}
            <Skeleton className="mt-3 h-40 rounded-xl" />
          </div>
        }
      >
        <View {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
