/**
 * Class lists shared by components and by links that look like them (a `<Link>` styled as a
 * button). The look itself is in src/design/components.css.
 */

export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'danger' | 'text-danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

/** An M3 button: `filled` for the main action, `tonal` next to it, `text` for the quiet ones,
 * `danger` (filled) and `text-danger` for destructive ones. */
export function buttonClasses(variant: ButtonVariant = 'filled', size: ButtonSize = 'md') {
  return `cp-btn cp-btn--${variant} ${size === 'md' ? '' : `cp-btn--${size}`} cp-state`
}

/** A text link inside a sentence. */
export const textLinkClasses = 'cp-link'
