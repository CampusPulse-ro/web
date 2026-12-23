import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import type { Me } from '../api/client'
import { useCampusVirtual } from '../api/useCampusVirtual'
import { useAuth } from '../auth'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { useDateTimeFormat } from '../i18n/format'
import { useSavedWhen } from '../i18n/savedWhen'
import { useCampusVirtualConnect } from './connectContext'

/**
 * The banner a Campus Virtual screen shows above its content when Campus Virtual can't feed it
 * (CampusPulse-ro/web#83): UPT not linked (link it), not connected (Connect), expired (Reconnect),
 * or a browser that can't connect (where to connect instead). Nothing while it loads, when it is
 * connected, or when it can't be read (Profile says why). `linkUpt` and `connect` are the screen's
 * own lines ("…to see your courses here").
 */
export function CampusVirtualNotice({
  user,
  linkUpt: linkUptLine,
  connect: connectLine,
  savedAt,
  className,
}: {
  user: Me
  linkUpt: string
  connect: string
  /** When the copy on screen was saved; null: nothing is shown; left out: it isn't about that. */
  savedAt?: number | null
  className?: string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const format = useDateTimeFormat()
  const savedWhen = useSavedWhen()
  const { linkUpt, uptBusy } = useAuth()
  const { supported, connect, leaving } = useCampusVirtualConnect()
  const status = useCampusVirtual(user.uptLinked)

  if (!user.uptLinked) {
    return (
      <Banner
        tone="info"
        className={className}
        action={
          <Button
            size="sm"
            icon="school"
            loading={uptBusy}
            onClick={() => {
              // Profile shows how linking goes, then Campus Virtual connects.
              void linkUpt()
              navigate('/profile')
            }}
          >
            {t('campusVirtual.notice.linkUpt')}
          </Button>
        }
      >
        {linkUptLine}
      </Banner>
    )
  }

  const state = status.data?.status
  if (state !== 'notConnected' && state !== 'reconnect') return null
  const expired = state === 'reconnect'
  const refusedAt = status.data?.refusedAt
  const expiredLine = [
    refusedAt
      ? t('campusVirtual.notice.endedOn', { date: format.date(Date.parse(refusedAt)) })
      : t('campusVirtual.notice.ended'),
    savedAt
      ? t('campusVirtual.notice.endedSaved', { when: savedWhen(savedAt) })
      : savedAt === null
        ? t('campusVirtual.notice.endedNothing')
        : '',
  ]
    .join(' ')
    .trim()

  return (
    <Banner
      tone="info"
      icon={expired ? 'warning' : 'menuBook'}
      className={className}
      action={
        supported ? (
          <Button size="sm" icon="link" loading={leaving} onClick={() => connect('notice')}>
            {expired ? t('campusVirtual.notice.reconnect') : t('campusVirtual.notice.connect')}
          </Button>
        ) : undefined
      }
    >
      {expired ? (
        <span className="block">{expiredLine}</span>
      ) : (
        supported && <span className="block">{connectLine}</span>
      )}
      {!supported && <span className="block">{t('campusVirtual.unsupported')}</span>}
    </Banner>
  )
}
