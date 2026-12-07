import type { ReactNode } from 'react'
import type { ShapeName } from '../design/shapes'
import { Icon, type IconName } from './Icon'
import { ShapeBadge } from './Shape'

/**
 * What a screen shows when there is nothing (yet): an icon on one of the design's shapes, a title
 * that says what will be here, a line on why it's empty or what to do, and an action if there is one.
 */
export function EmptyState({
  icon,
  shape = 'cookie9',
  title,
  children,
  action,
  headingLevel: Heading = 'h2',
}: {
  icon: IconName
  shape?: ShapeName
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
  headingLevel?: 'h1' | 'h2' | 'h3'
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-10 text-center">
      <ShapeBadge shape={shape} size={88} fill="var(--color-surface-container-highest)">
        <Icon name={icon} size={36} className="text-primary" />
      </ShapeBadge>
      <Heading className="m-0 mt-3 text-title-l text-on-surface">{title}</Heading>
      {children && <div className="text-body-m text-on-surface-variant">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}
