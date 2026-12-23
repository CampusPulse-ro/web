import type { ReactNode } from 'react'
import { Icon, type IconName } from '../components/Icon'
import { capital } from '../i18n/format'

/** A row of D's "When" list: the date, and what it means under it. */
export function WhenRow({
  icon,
  date,
  meaning,
  tone,
}: {
  icon: IconName
  date: string
  meaning: ReactNode
  tone?: 'error' | 'primary'
}) {
  return (
    <li className="cp-item cp-item--three">
      <span className="cp-item-lead">
        <Icon name={icon} />
      </span>
      <span className="cp-item-body">
        <span className="text-body-l tabular-nums">{capital(date)}</span>
        <span
          className={`text-body-m ${
            tone === 'error'
              ? 'text-error'
              : tone === 'primary'
                ? 'text-primary'
                : 'text-on-surface-variant'
          }`}
        >
          {meaning}
        </span>
      </span>
    </li>
  )
}
