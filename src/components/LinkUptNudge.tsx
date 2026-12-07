import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import type { Me } from '../api/client'
import { useAuth } from '../auth'
import { Button } from './Button'
import { IconButton } from './IconButton'

/** Remembers, per account on this device, that the student closed the "link UPT" nudge. */
const nudgeKey = (userId: string) => `campuspulse.linkUptNudgeDismissed.${userId}`

function nudgeDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(nudgeKey(userId)) === '1'
  } catch {
    return false
  }
}

/**
 * One quiet card while UPT isn't linked: linking starts right here (the Microsoft window), and
 * Profile then shows how it went. Closing it hides it on this device. Never blocks anything.
 */
export function LinkUptNudge({ user }: { user: Me }) {
  const { t } = useTranslation()
  const { linkUpt, uptBusy } = useAuth()
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState(() => nudgeDismissed(user.id))
  if (dismissed || user.uptLinked) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(nudgeKey(user.id), '1')
    } catch {
      // storage blocked: hidden for this visit only
    }
  }

  return (
    <section
      aria-labelledby="link-upt-title"
      className="flex items-start gap-2 rounded-xl bg-primary-container py-4 pr-2 pl-5 text-on-primary-container"
    >
      <div className="@container flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-3 @md:flex-row @md:items-center">
          <div className="min-w-0 flex-1">
            <h2 id="link-upt-title" className="m-0 text-title-m">
              {t('linkUpt.title')}
            </h2>
            <p className="m-0 text-body-m">{t('linkUpt.message')}</p>
          </div>
          <Button
            icon="school"
            className="self-start @md:self-center"
            loading={uptBusy}
            onClick={() => {
              void linkUpt()
              navigate('/profile')
            }}
          >
            {t('linkUpt.action')}
          </Button>
        </div>
      </div>
      <IconButton
        icon="close"
        label={t('linkUpt.dismiss')}
        className="text-on-primary-container"
        onClick={dismiss}
      />
    </section>
  )
}
