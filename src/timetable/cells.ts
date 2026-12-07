/**
 * How a calendar cell looks: its subject's colours as the `--b-*` variables `.cp-cell` reads
 * (components.css), and which of the two designs it uses. A course is one treatment; a lab, a
 * seminar or a project (the subject's "activity" part) is the other.
 */
import type { CSSProperties } from 'react'
import { classKind, type Cls } from './model'

/**
 * `plus`: D's raised cell refined (the default): a past class keeps a hint of its subject's
 * colour, the class on now shades the part already gone, the cell lifts under the pointer.
 * `d`: prototype D's raised cell as it was, to compare (`?cells=d`).
 */
export type CellVariant = 'plus' | 'd'

export const cellKind = (c: Cls) => (classKind(c) === 'course' ? 'course' : 'activity')

/** The cell's fill, tint, edge, sheen and ink for its subject, or quieter once it's over. */
export function cellVars(tone: number, past: boolean, variant: CellVariant): CSSProperties {
  const color = `var(--color-subject-${tone})`
  const container = `var(--color-subject-${tone}-container)`
  const vars = past
    ? {
        '--b-fill': 'var(--color-surface-container-high)',
        '--b-tint': 'var(--color-surface-container)',
        '--b-line': 'var(--color-outline)',
        '--b-edge':
          variant === 'plus'
            ? `color-mix(in srgb, ${color} 28%, transparent)`
            : 'var(--color-outline-variant)',
        '--b-sheen': 'transparent',
        '--b-ink': 'var(--color-on-surface-variant)',
      }
    : {
        '--b-fill': container,
        '--b-tint': `color-mix(in srgb, ${container} 42%, var(--color-surface))`,
        '--b-line': color,
        '--b-edge': `color-mix(in srgb, ${color} 50%, transparent)`,
        '--b-sheen': `color-mix(in srgb, var(--color-on-subject-${tone}-container) 10%, transparent)`,
        '--b-ink': `var(--color-on-subject-${tone}-container)`,
      }
  return vars as CSSProperties
}
