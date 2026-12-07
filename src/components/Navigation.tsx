import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Icon } from './Icon'
import { destinations, useIsCurrent } from './destinations'

function NavItems() {
  const { t } = useTranslation()
  const isCurrent = useIsCurrent()
  return destinations.map((destination) => {
    const current = isCurrent(destination.path)
    return (
      <Link
        key={destination.path}
        to={destination.path}
        className="cp-nav-item"
        aria-current={current ? 'page' : undefined}
      >
        <span className="cp-nav-ind">
          <Icon name={current ? destination.iconSelected : destination.icon} />
        </span>
        <span className="cp-nav-label text-label-m">{t(destination.label)}</span>
      </Link>
    )
  })
}

/** The phone's M3 navigation bar, fixed at the bottom. */
export function NavBar() {
  const { t } = useTranslation()
  return (
    <nav className="cp-navbar" aria-label={t('nav.main')}>
      <NavItems />
    </nav>
  )
}

/** The M3 navigation rail of wider windows: the logo on top, Profile at the foot. */
export function NavRail({ top, bottom }: { top?: ReactNode; bottom?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <nav className="cp-rail" aria-label={t('nav.main')}>
      <div className="mb-6">{top}</div>
      <NavItems />
      <div className="mt-auto">{bottom}</div>
    </nav>
  )
}
