import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Banner } from './Banner'
import { Button } from './Button'
import { Icon } from './Icon'
import { Skeleton } from './Skeleton'

/**
 * The app's one way to say a view is waiting to be online (#115): offline, with nothing saved here
 * to show instead. It loads by itself once the device is back online (TanStack Query resumes paused
 * queries), so there's nothing to press. Shown where the view's skeleton would be.
 */
export function NothingSaved({
  children,
  onRetry,
  className,
}: {
  /** The view's own words, where it has them (a file: "isn't saved on this device"). */
  children?: ReactNode
  /** Only where it doesn't resume by itself once online. */
  onRetry?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-body-m text-on-surface-variant ${className ?? ''}`}
    >
      <Icon name="cloudOff" size={20} className="flex-none" />
      <span className="min-w-0 flex-1">{children ?? t('saved.nothingYet')}</span>
      {onRetry && (
        <Button variant="text" size="sm" icon="refresh" onClick={onRetry}>
          {t('saved.retry')}
        </Button>
      )}
    </div>
  )
}

/**
 * The app's one way to say a view couldn't load and has nothing to show (#115): an error banner
 * with Try again, which spins while it tries. (With saved data on screen, `SavedDataNotice` or
 * `CvNotice` say so quietly instead; Campus Virtual's own problems are `CvNotice`'s.)
 */
export function LoadError({
  children,
  onRetry,
  retrying = false,
  className,
}: {
  children: ReactNode
  onRetry?: () => void
  retrying?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <Banner
      tone="error"
      role="alert"
      className={className}
      action={
        onRetry && (
          <Button variant="text" size="sm" icon="refresh" loading={retrying} onClick={onRetry}>
            {t('saved.retry')}
          </Button>
        )
      }
    >
      {children}
    </Banner>
  )
}

/**
 * A list on its way (#115): rows shaped like the list's own (`cp-list`: rounded ends, square
 * joins), in a status region named after what loads.
 */
export function ListRowsSkeleton({
  label,
  rows = 3,
  height = 'h-18',
  className,
}: {
  label: string
  rows?: number
  height?: 'h-14' | 'h-16' | 'h-18'
  className?: string
}) {
  return (
    <div role="status" aria-label={label} className={`flex flex-col gap-0.5 ${className ?? ''}`}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton
          key={i}
          className={`${height} ${
            rows === 1
              ? 'rounded-lg-inc'
              : i === 0
                ? 'rounded-t-lg-inc rounded-b-xs'
                : i === rows - 1
                  ? 'rounded-t-xs rounded-b-lg-inc'
                  : 'rounded-xs'
          }`}
        />
      ))}
    </div>
  )
}
