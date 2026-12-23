import { useEffect, useImperativeHandle, useRef, type ButtonHTMLAttributes, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { announce } from './announce'
import { Icon, type IconName } from './Icon'
import { LoadingIndicator } from './Shape'
import { buttonClasses, type ButtonSize, type ButtonVariant } from './styles'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** A leading icon. */
  icon?: IconName
  /** The loading indicator replaces the icon and clicks are blocked; the label stays, so the
   * button keeps its size. It keeps the focus too, which a disabled button would lose. */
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
  onClick,
  ref,
  ...rest
}: ButtonProps) {
  const { t } = useTranslation()
  const iconSize = size === 'lg' ? 20 : 18
  const button = useRef<HTMLButtonElement>(null)
  useImperativeHandle(ref, () => button.current!)
  // The student pressed it and waits: said once it takes longer than a moment.
  const working = t('common.working')
  useEffect(() => {
    if (!loading || document.activeElement !== button.current) return
    const timer = window.setTimeout(() => announce(working), 700)
    return () => window.clearTimeout(timer)
  }, [loading, working])
  return (
    <button
      ref={button}
      type={type}
      disabled={disabled && !loading}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      className={`${buttonClasses(variant, size)} ${className ?? ''}`}
      // Also for Enter in a form's field, which presses the form's button.
      onClick={loading ? (event) => event.preventDefault() : onClick}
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
