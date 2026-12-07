import { ShapeBadge } from './Shape'

/** The mark's letters: part of the logo, the same in every language. */
const mark = 'cp'

/** CampusPulse's mark: "cp" on the 12-lobed cookie. Decorative: a name or label goes beside it. */
export function Logo({ size = 48 }: { size?: number }) {
  return (
    <ShapeBadge shape="cookie12" size={size} fill="var(--color-primary)">
      <span
        aria-hidden="true"
        className="font-bold text-on-primary font-narrow"
        style={{ fontSize: Math.round(size / 3) }}
      >
        {mark}
      </span>
    </ShapeBadge>
  )
}
