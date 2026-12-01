import { Fragment, type ReactNode } from 'react'

/**
 * A name or email that may have to wrap: break opportunities after `.`, `+`, `_`, `-` and before
 * `@`, so "sebastian.boghiu+webold@gmail.com" wraps as "sebastian.boghiu+" / "webold@gmail.com"
 * rather than between any two letters. A part still too long for its line breaks anywhere.
 * Copying the text copies it unchanged (`<wbr>` adds no character).
 */
export function Breakable({
  as: Tag = 'span',
  className,
  children,
}: {
  /** `strong` for a name in bold inside a sentence. */
  as?: 'span' | 'strong'
  className?: string
  children?: ReactNode
}) {
  // A string, or (from `<Trans>`) a list of strings.
  const text =
    typeof children === 'string'
      ? children
      : Array.isArray(children) && children.every((child) => typeof child === 'string')
        ? children.join('')
        : null
  if (text === null) return <Tag className={`wrap-anywhere ${className ?? ''}`}>{children}</Tag>
  const parts = text.split(/(?<=[.+_-])|(?=@)/)
  return (
    <Tag className={`wrap-anywhere ${className ?? ''}`}>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </Tag>
  )
}
