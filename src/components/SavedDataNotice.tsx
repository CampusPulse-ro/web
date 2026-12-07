import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth'
import { campusDate, useDateTimeFormat, useMinute } from '../i18n/format'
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
  const format = useDateTimeFormat()
  const now = useMinute()
  const online = useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline())

  const unreachable = status === 'unreachable' || query.isError
  if (query.data === undefined || !query.dataUpdatedAt || (online && !unreachable)) return null

  const savedAt = query.dataUpdatedAt
  const when =
    campusDate(savedAt) === campusDate(now)
      ? format.time(savedAt)
      : format.custom(savedAt, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })

  return (
    <div
      role="status"
      className={`flex items-center gap-3 rounded-lg-inc bg-surface-container-high py-2 pr-2 pl-4 text-body-m text-on-surface-variant ${className ?? ''}`}
    >
      <Icon name="history" size={20} />
      <span className="min-w-0 flex-1 py-1.5">
        {online ? t('saved.unreachable', { when }) : t('saved.offline', { when })}
      </span>
      {online && (
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className="cp-btn cp-btn--text cp-btn--sm cp-state shrink-0"
        >
          {t('saved.retry')}
        </button>
      )}
    </div>
  )
}
