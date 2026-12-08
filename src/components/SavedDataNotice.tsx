import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth'
import { useSavedWhen } from '../i18n/savedWhen'
import { Icon } from './Icon'

/** The parts of a query result this needs (any `useQuery` result has them). */
export interface SavedQuery {
  data: unknown
  dataUpdatedAt: number
  isError: boolean
  isFetching: boolean
  refetch: () => Promise<unknown>
}

function subscribeOnline(listener: () => void) {
  return onlineManager.subscribe(listener)
}

/**
 * One quiet line while a page shows saved data instead of fresh: offline, or the API (or the
 * session behind it) can't be reached. Says when the data was saved, and offers a retry when the
 * device is online.
 */
export function SavedDataNotice({ query, className }: { query: SavedQuery; className?: string }) {
  const { t } = useTranslation()
  const { status } = useAuth()
  const savedWhen = useSavedWhen()
  const online = useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline())

  const unreachable = status === 'unreachable' || query.isError
  if (query.data === undefined || !query.dataUpdatedAt || (online && !unreachable)) return null
  const when = savedWhen(query.dataUpdatedAt)
  return (
    <SavedLine
      className={className}
      onRetry={online ? () => void query.refetch() : undefined}
      retrying={query.isFetching}
    >
      {online ? t('saved.unreachable', { when }) : t('saved.offline', { when })}
    </SavedLine>
  )
}

/**
 * The quiet line itself (#115): saved data is on screen, and why it isn't fresh. The same for
 * CampusPulse's own data and Campus Virtual's (`CvNotice`), with Try again when it can help.
 */
export function SavedLine({
  children,
  onRetry,
  retrying = false,
  className,
}: {
  children: string
  onRetry?: () => void
  retrying?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      className={`flex items-center gap-3 rounded-lg-inc bg-surface-container-high py-2 pr-2 pl-4 text-body-m text-on-surface-variant ${className ?? ''}`}
    >
      <Icon name="history" size={20} />
      <span className="min-w-0 flex-1 py-1.5">{children}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="cp-btn cp-btn--text cp-btn--sm cp-state shrink-0"
        >
          {t('saved.retry')}
        </button>
      )}
    </div>
  )
}
