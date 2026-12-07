import type { ButtonHTMLAttributes, Ref } from 'react'
import { Icon, type IconName } from './Icon'
import { LoadingIndicator } from './Shape'
import { buttonClasses, type ButtonSize, type ButtonVariant } from './styles'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** A leading icon. */
  icon?: IconName
  /** The loading indicator replaces the icon and clicks are blocked; the label stays, so the
   * button keeps its size. */
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** An M3 Expressive button: pill-shaped, its corners square off while pressed. */
export function Button({
  variant = 'filled',
  size = 'md',
  icon,
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const iconSize = size === 'lg' ? 20 : 18
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${buttonClasses(variant, size)} ${className ?? ''}`}
      {...rest}
    >
      {loading ? (
        <LoadingIndicator contained={false} size={iconSize} />
      ) : (
        icon && <Icon name={icon} size={iconSize} />
      )}
      {children}
    </button>
  )
}
