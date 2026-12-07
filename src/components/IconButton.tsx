import type { ButtonHTMLAttributes, Ref } from 'react'
import { Icon, type IconName } from './Icon'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName
  /** What it does, read out (there is no visible text). */
  label: string
  variant?: 'standard' | 'tonal'
  size?: 'md' | 'lg'
  ref?: Ref<HTMLButtonElement>
}

/** An M3 icon button: a 40 px circle (48 px touch target) whose corners square off while pressed. */
export function IconButton({
  icon,
  label,
  variant = 'standard',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={`cp-icon-btn cp-state ${variant === 'tonal' ? 'cp-icon-btn--tonal' : ''} ${
        size === 'lg' ? 'cp-icon-btn--lg' : ''
      } ${className ?? ''}`}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  )
}
