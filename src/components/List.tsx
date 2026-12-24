import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './Icon'
import { webAddress } from '../addresses'

/**
 * A grouped list (M3 Expressive's "segmented" list): items on `surface-container`, 2 px apart,
 * the group's outer corners rounded. Children are `ListItem`s (or `li`s holding a `cp-item`,
 * like `SwitchRow`).
 */
export function List({
  children,
  className,
  label,
}: {
  children: ReactNode
  className?: string
  /** Names the list for screen readers when no heading does. */
  label?: string
}) {
  return (
    <ul className={`cp-list @container ${className ?? ''}`} aria-label={label}>
      {children}
    </ul>
  )
}

interface ItemContent {
  /** A leading icon, or any leading element (an avatar). */
  icon?: IconName
  leading?: ReactNode
  headline: ReactNode
  supporting?: ReactNode
  trailing?: ReactNode
  /** Destructive: the headline and icon in `error`. */
  danger?: boolean
  /** In a narrow list (a phone), the trailing content (a button) moves under the text instead of
   * squeezing it. */
  wrapTrailing?: boolean
}

type ItemAction =
  | { onClick: () => void; to?: never; href?: never; disabled?: boolean }
  | {
      to: string
      onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
      href?: never
      disabled?: never
    }
  | { href: string; onClick?: never; to?: never; disabled?: never }
  | { onClick?: never; to?: never; href?: never; disabled?: never }

/**
 * One row: leading icon or avatar, a headline and supporting line, trailing content. With
 * `onClick` it is a button, with `to` a link inside the app, with `href` a link out (new tab);
 * otherwise plain.
 */
export function ListItem(
  props: ItemContent &
    ItemAction & {
      className?: string
      /** Names it for Back: the page it opens grows out of it and returns into it (`origin.ts`). */
      originKey?: string
    },
) {
  const { icon, leading, headline, supporting, trailing, danger, wrapTrailing, className } = props
  const classes = `cp-item ${supporting ? 'cp-item--three' : ''} ${
    props.onClick || props.to || props.href ? 'cp-state' : ''
  } ${wrapTrailing ? 'flex-wrap gap-y-1 py-3 @md:flex-nowrap' : ''} ${className ?? ''}`
  const content = (
    <>
      {(icon || leading) && (
        <span className={`cp-item-lead ${danger ? 'text-error' : ''}`}>
          {leading ?? (icon && <Icon name={icon} />)}
        </span>
      )}
      <span className={`cp-item-body ${wrapTrailing ? 'basis-0' : ''}`}>
        <span className={`text-body-l ${danger ? 'text-error' : ''}`}>{headline}</span>
        {supporting && <span className="text-body-m text-on-surface-variant">{supporting}</span>}
      </span>
      {trailing && (
        <span
          className={`cp-item-trail ${
            wrapTrailing ? '@max-md:basis-full @max-md:items-start @max-md:pl-7' : ''
          }`}
        >
          {trailing}
        </span>
      )}
    </>
  )
  return (
    <li>
      {props.to !== undefined ? (
        <Link
          to={props.to}
          onClick={props.onClick}
          className={classes}
          data-origin-key={props.originKey}
        >
          {content}
        </Link>
      ) : props.href !== undefined ? (
        <a
          href={webAddress(props.href)}
          target="_blank"
          rel="noopener noreferrer"
          className={classes}
        >
          {content}
        </a>
      ) : props.onClick ? (
        <button type="button" onClick={props.onClick} disabled={props.disabled} className={classes}>
          {content}
        </button>
      ) : (
        <div className={classes}>{content}</div>
      )}
    </li>
  )
}

/** A section's title above a list, in `primary`; `count` sits at its end. */
export function SectionTitle({
  id,
  children,
  count,
  danger = false,
  icon,
  as: Heading = 'h2',
}: {
  id?: string
  children: ReactNode
  count?: number
  danger?: boolean
  icon?: IconName
  as?: 'h2' | 'h3'
}) {
  return (
    <Heading id={id} className={`cp-section-title ${danger ? 'text-error' : ''}`}>
      <span className="flex items-center gap-2">
        {icon && <Icon name={icon} size={18} />}
        {children}
      </span>
      {count !== undefined && (
        <span className="text-body-s font-normal text-on-surface-variant">{count}</span>
      )}
    </Heading>
  )
}
