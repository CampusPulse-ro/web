import { useId, type ComponentProps, type ReactNode } from 'react'
import { Icon } from './Icon'

interface FieldProps {
  label: ReactNode
  /** A line under the field that helps fill it in. */
  hint?: ReactNode
  /** What's wrong with the value: the field's edge turns `error` and it is read out with it. */
  error?: ReactNode
}

/** The label above, the hint and error under the field, tied to it for screen readers. */
function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: FieldProps & { id: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ''}`}>
      <label htmlFor={id} className="text-label-l text-on-surface">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="m-0 flex items-start gap-1.5 text-body-s text-error">
          <Icon name="error" size={16} className="mt-px" />
          <span>{error}</span>
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="m-0 text-body-s text-on-surface-variant">
          {hint}
        </p>
      )}
    </div>
  )
}

function describedBy(id: string, { hint, error }: Pick<FieldProps, 'hint' | 'error'>) {
  return [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ')
}

export interface TextFieldProps extends FieldProps, Omit<ComponentProps<'input'>, 'id'> {
  /** Extra classes for the input itself (size, text). */
  inputClassName?: string
}

/** M3's filled text field, as a rounded tonal box with its label above. */
export function TextField({
  label,
  hint,
  error,
  inputClassName,
  className,
  ...rest
}: TextFieldProps) {
  const id = useId()
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <input
        id={id}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy(id, { hint, error }) || undefined}
        className={`cp-field ${inputClassName ?? ''}`}
        {...rest}
      />
    </Field>
  )
}

export interface TextAreaProps extends FieldProps, Omit<ComponentProps<'textarea'>, 'id'> {}

/** The same field for several lines. */
export function TextArea({ label, hint, error, className, ...rest }: TextAreaProps) {
  const id = useId()
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { hint, error }) || undefined}
        className="cp-field resize-y"
        {...rest}
      />
    </Field>
  )
}
