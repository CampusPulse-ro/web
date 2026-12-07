import type { ReactNode } from 'react'
import { haptic } from '../design/haptics'
import { Icon, type IconName } from './Icon'

/** M3's switch, drawn only: the row around it is the control (`SwitchRow`). */
function SwitchTrack() {
  return (
    <span className="cp-switch" aria-hidden="true">
      <span className="cp-switch-thumb">
        <Icon name="check" size={16} />
      </span>
    </span>
  )
}

/** A list row that is one big switch (M3: the whole item toggles). Put it in a `List`. */
export function SwitchRow({
  checked,
  onChange,
  icon,
  label,
  supporting,
  disabled = false,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  icon?: IconName
  label: ReactNode
  supporting?: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="cp-item cp-item--three cp-state"
      onClick={() => {
        if (!checked) haptic('success')
        onChange(!checked)
      }}
    >
      {icon && (
        <span className="cp-item-lead">
          <Icon name={icon} />
        </span>
      )}
      <span className="cp-item-body">
        <span className="text-body-l">{label}</span>
        {supporting && <span className="text-body-m text-on-surface-variant">{supporting}</span>}
      </span>
      <SwitchTrack />
    </button>
  )
}
