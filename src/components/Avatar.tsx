import type { Me } from '../api/client'
import { getInitials } from '../auth/utils'

/** The account's initials on a circle (the account has no picture). */
export function Avatar({ user, size }: { user: Me | null; size: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full bg-primary-fixed-dim font-semibold text-on-primary-fixed"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {user ? getInitials(user.displayName || user.email || '') : ''}
    </span>
  )
}
