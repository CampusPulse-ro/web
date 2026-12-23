import { useTranslation } from 'react-i18next'
import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useAuth } from '../auth'
import { CampusVirtualNotice } from '../campusVirtual/CampusVirtualNotice'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { SavedLine } from '../components/SavedDataNotice'
import { useSavedWhen } from '../i18n/savedWhen'
import type { InfoProblem } from './info'

/**
 * Why Campus Virtual can't feed this screen, and the way forward (`courses-ux-spec` §4.3): link
 * UPT, connect Campus Virtual or connect it again (`CampusVirtualNotice`, from the connect flow),
 * or try again while it isn't answering (with when the copy shown was saved, if there is one).
 * `context` picks the screen's own line.
 */
export function CvNotice({
  problem,
  context,
  savedAt,
  onRetry,
  retrying = false,
  className,
}: {
  problem: InfoProblem
  context:
    | 'deadlines'
    | 'activity'
    | 'courses'
    | 'course'
    | 'messages'
    | 'conversation'
    | 'notifications'
    | 'announcements'
    | 'grades'
  /** When the copy on screen was saved, if one is shown. */
  savedAt?: number | null
  onRetry?: () => void
  retrying?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const savedWhen = useSavedWhen()
  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  )

  // Link UPT, connect, reconnect: the connect flow's own banner (#83), with this screen's lines.
  if (problem === 'notLinked' || problem === 'notConnected' || problem === 'reconnect')
    return user ? (
      <CampusVirtualNotice
        user={user}
        linkUpt={t(`cvState.notLinked.${context}`)}
        connect={t(`cvState.notConnected.${context}`)}
        // Something to load again and no copy of it: nothing is shown.
        savedAt={savedAt ?? (onRetry ? null : undefined)}
        className={className}
      />
    ) : null

  // Saved data is on screen: one quiet line, as for CampusPulse's own data (#115), never an
  // error banner over what's still there.
  if (savedAt)
    return (
      <SavedLine className={className} onRetry={online ? onRetry : undefined} retrying={retrying}>
        {!online
          ? t('saved.offline', { when: savedWhen(savedAt) })
          : problem === 'unavailable'
            ? t('cvState.unavailableSaved', { when: savedWhen(savedAt) })
            : t('cvState.failedSaved', { when: savedWhen(savedAt) })}
      </SavedLine>
    )
  const retry = onRetry && (
    <Button variant="text" size="sm" icon="refresh" loading={retrying} onClick={onRetry}>
      {t('cvState.retry')}
    </Button>
  )
  if (problem === 'unavailable')
    return (
      <Banner tone="info" icon="cloudOff" role="status" className={className} action={retry}>
        {t('cvState.unavailable')}
      </Banner>
    )
  return (
    <Banner tone="error" role="alert" className={className} action={retry}>
      {t(`cvState.failed.${context}`)}
    </Banner>
  )
}
