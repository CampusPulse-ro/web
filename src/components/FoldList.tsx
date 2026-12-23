import { m } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { springs } from '../design/motion'
import { Icon, type IconName } from './Icon'
import { Reveal } from './Reveal'

/**
 * A group folded under its own row (Done, Past, the day's earlier classes): the row opens and
 * closes it, all its items as one. The label holds their count. `children`: the items' `li`s.
 */
export function FoldList({
  icon,
  label,
  children,
}: {
  icon: IconName
  label: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="cp-fold" data-open={open ? '' : undefined}>
      <button
        type="button"
        className="cp-item cp-item--past cp-state"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="cp-item-lead">
          <Icon name={icon} />
        </span>
        <span className="cp-item-body text-body-l text-on-surface-variant">{label}</span>
        <m.span
          initial={false}
          animate={{ rotate: open ? 180 : 0 }}
          transition={springs.spatialFast}
          className="grid text-on-surface-variant"
        >
          <Icon name="keyboardArrowDown" />
        </m.span>
      </button>
      <Reveal fold show={open}>
        <ul className="cp-list @container pt-0.5">{children}</ul>
      </Reveal>
    </div>
  )
}
