import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useReducedMotion } from '../design/media'
import { easing } from '../design/motion'
import { Icon, type IconName } from './Icon'

export type MenuEntry =
  | {
      label: string
      icon?: IconName
      onSelect: () => void
      disabled?: boolean
      /** One of a set of choices (a radio item): the current one is checked. */
      checked?: boolean
    }
  | { heading: string }
  | { separator: true }

const ITEMS = '[role^="menuitem"]:not([disabled])'

const isItem = (entry: MenuEntry): entry is Extract<MenuEntry, { onSelect: () => void }> =>
  'onSelect' in entry

/**
 * An M3 menu behind an icon button (⋮). It opens in the top layer (a manual popover), so a panel's
 * edge or a dialog never clips it, and stays inside a dialog's DOM, so a modal page doesn't make
 * it inert. Arrow keys, Home and End move between items; Escape and Tab close it, and focus goes
 * back to the button. Escape stops there: it doesn't also close the panel the menu is in.
 *
 * It grows out of the button's corner and folds back towards it (reduced motion: a fade). Focus
 * and the choice don't wait for the way out.
 */
export function MenuButton({
  label,
  icon = 'moreVert',
  entries,
  className,
}: {
  label: string
  icon?: IconName
  entries: MenuEntry[]
  className?: string
}) {
  const [open, setOpen] = useState(false)
  /** What it showed when it closed, kept until it has folded: a choice can change the entries. */
  const [folding, setFolding] = useState<MenuEntry[] | null>(null)
  const reduced = useReducedMotion()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{
    top: number
    left: number
    transformOrigin: string
  } | null>(null)
  const id = useId()

  const latest = useRef(entries)
  useEffect(() => {
    latest.current = entries
  })
  const fold = () => {
    setFolding(latest.current)
    setOpen(false)
  }
  const close = () => {
    fold()
    button.current?.focus()
  }

  useLayoutEffect(() => {
    const element = menu.current
    if (!element) return
    let motion: Animation | undefined
    if (open) {
      if (!element.matches(':popover-open')) element.showPopover()
      // Below the button, its right edge on the button's, kept inside the window.
      const anchor = button.current?.getBoundingClientRect()
      const box = element.getBoundingClientRect()
      if (anchor) {
        const left = Math.max(
          8,
          Math.min(anchor.right - box.width, window.innerWidth - box.width - 8),
        )
        const below = anchor.bottom + 4
        const above = below + box.height > window.innerHeight - 8
        const top = above ? Math.max(8, anchor.top - box.height - 4) : below
        const middle = anchor.left + anchor.width / 2 - left
        setPosition({ top, left, transformOrigin: `${middle}px ${above ? '100%' : '0'}` })
      }
      element.querySelector<HTMLElement>(ITEMS)?.focus()
      element.animate({ opacity: [0, 1] }, { duration: 100, easing: 'ease-out' })
      if (!reduced)
        element.animate(
          { transform: ['scale(0.8)', 'none'] },
          { duration: 220, easing: easing.spatialDefault },
        )
    } else if (element.matches(':popover-open')) {
      motion = element.animate(
        { opacity: [1, 0], ...(reduced ? {} : { transform: ['none', 'scale(0.92)'] }) },
        { duration: 90, easing: 'ease-in', fill: 'forwards' },
      )
      motion.onfinish = () => {
        element.hidePopover()
        motion?.cancel()
        setFolding(null)
      }
    }
    // Opened again on its way out: it starts over from the menu as it is.
    return () => motion?.cancel()
  }, [open, reduced])

  // A press outside closes it; so does Escape wherever focus is, and only the menu closes.
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!menu.current?.contains(target) && !button.current?.contains(target)) fold()
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      fold()
      button.current?.focus()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const go = (index: number) => items[(index + items.length) % items.length]?.focus()
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      // From the button on: the folding menu is inert already, so Tab passes over it.
      close()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      go(at + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      go(at - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      go(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      go(items.length - 1)
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={`cp-icon-btn cp-state ${className ?? ''}`}
        onClick={() => (open ? fold() : setOpen(true))}
      >
        <Icon name={icon} />
      </button>
      <div
        ref={menu}
        id={id}
        popover="manual"
        role="menu"
        aria-label={label}
        inert={!open}
        className="cp-menu"
        // Transparent (not hidden) until placed: a hidden element can't take focus.
        style={
          position
            ? { ...position, pointerEvents: open ? undefined : 'none' }
            : { opacity: 0, pointerEvents: 'none' }
        }
        onKeyDown={onKeyDown}
      >
        {(open ? entries : folding)?.map((entry, index) =>
          'separator' in entry ? (
            <div key={`s${index}`} role="separator" className="cp-menu-separator" />
          ) : 'heading' in entry ? (
            <div key={`h${index}`} role="presentation" className="cp-menu-heading">
              {entry.heading}
            </div>
          ) : isItem(entry) ? (
            <button
              key={entry.label}
              type="button"
              role={entry.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={entry.checked}
              disabled={entry.disabled}
              className="cp-menu-item cp-state"
              onClick={() => {
                close()
                entry.onSelect()
              }}
            >
              {entry.icon ? <Icon name={entry.icon} size={20} /> : <span className="w-5" />}
              <span className="min-w-0 flex-1 truncate">{entry.label}</span>
              {entry.checked && <Icon name="check" size={20} className="text-primary" />}
            </button>
          ) : null,
        )}
      </div>
    </>
  )
}
