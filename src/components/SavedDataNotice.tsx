import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth'
import { campusDate, useDateTimeFormat, useMinute } from '../i18n/format'
import { Icon } from './Icon'
import { textLinkClasses } from './styles'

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
export function SavedDataNotice({ query }: { query: SavedQuery }) {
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
    <p role="status" className="m-0 flex items-start gap-2 text-body-small text-ink-muted">
      <Icon name="clock" size={16} className="mt-0.5 shrink-0" />
      <span>
        {online ? t('saved.unreachable', { when }) : t('saved.offline', { when })}
        {online && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              className={`cursor-pointer disabled:cursor-default disabled:opacity-60 ${textLinkClasses}`}
            >
              {t('saved.retry')}
            </button>
          </>
        )}
      </span>
    </p>
  )
}
