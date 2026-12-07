import { m } from 'motion/react'
import { useId, useRef, type ReactNode } from 'react'
import { haptic } from '../design/haptics'
import { springs } from '../design/motion'
import { Icon, type IconName } from './Icon'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  icon?: IconName
  disabled?: boolean
  /** The option's language, when its label is a language's own name. */
  lang?: string
}

/**
 * A segmented control: a track with a thumb that slides to the chosen option on a spring, so a
 * fast second tap turns it around mid-way. A radio group: Tab reaches the chosen option, the arrow
 * keys move the choice.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  small = false,
  disabled = false,
  className,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /** The group's name, read out. */
  label: string
  small?: boolean
  disabled?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  const move = (step: number) => {
    const enabled = options.filter((option) => !option.disabled)
    const index = enabled.findIndex((option) => option.value === value)
    const next = enabled[(index + step + enabled.length) % enabled.length]
    haptic('selection')
    onChange(next.value)
    // Focus follows the choice at once, even when the new value arrives later (a save that
    // updates it after a round trip).
    ref.current?.querySelectorAll<HTMLButtonElement>('button')[options.indexOf(next)]?.focus()
  }
  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={`cp-seg ${small ? 'cp-seg--sm' : ''} ${className ?? ''}`}
      onKeyDown={(event) => {
        if (disabled) return
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault()
          move(1)
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault()
          move(-1)
        }
      }}
    >
      {options.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            lang={option.lang}
            tabIndex={on ? 0 : -1}
            disabled={disabled || option.disabled}
            onClick={() => {
              if (option.value !== value) haptic('selection')
              onChange(option.value)
            }}
          >
            {on && (
              <m.span
                layoutId={`segment-${id}`}
                className="cp-seg-thumb"
                transition={springs.spatialFast}
              />
            )}
            <span className="relative flex min-w-0 items-center gap-1.5">
              {option.icon && <Icon name={option.icon} size={18} />}
              {option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
