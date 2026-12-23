import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export type BannerTone = 'info' | 'success' | 'error'

const tones: Record<BannerTone, { box: string; icon: string; iconName: IconName }> = {
  info: {
    box: 'bg-surface-container-high text-on-surface',
    icon: 'text-primary',
    iconName: 'info',
  },
  success: {
    box: 'bg-success-container text-on-success-container',
    icon: 'text-on-success-container',
    iconName: 'checkCircle',
  },
  error: {
    box: 'bg-error-container text-on-error-container',
    icon: 'text-on-error-container',
    iconName: 'error',
  },
}

export interface BannerProps {
  tone: BannerTone
  /** Another icon than the tone's (e.g. `warning` on an info banner that needs action). */
  icon?: IconName
  children: ReactNode
  /** A button or link after the message (e.g. "Link UPT"). */
  action?: ReactNode
  /** Shows a close button with this label. */
  dismissLabel?: string
  onDismiss?: () => void
  /** Read out when it appears: `alert` for errors the student must see, `status` for the rest. */
  role?: 'alert' | 'status'
  className?: string
}

/** A message that sits in the page, on its tone's container colour. */
export function Banner({
  tone,
  icon,
  children,
  action,
  dismissLabel,
  onDismiss,
  role,
  className,
}: BannerProps) {
  const style = tones[tone]
  return (
    <div
      role={role}
      // As wide as there is room: a container has no width by its content, so in a column that fits its
      // items to theirs it would be as narrow as a letter.
      className={`@container flex w-full items-start gap-3 rounded-lg-inc py-3 pr-2 pl-4 text-body-m ${style.box} ${
        onDismiss ? '' : 'pr-4'
      } ${className ?? ''}`}
    >
      <Icon name={icon ?? style.iconName} size={20} className={`mt-0.5 ${style.icon}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 self-center @md:flex-row @md:items-center @md:justify-between @md:gap-4">
        <div className="min-w-0">{children}</div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {onDismiss && dismissLabel && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="cp-icon-btn cp-state -my-2 text-current"
        >
          <Icon name="close" size={20} />
        </button>
      )}
    </div>
  )
}
