import { m } from 'motion/react'
import { springs } from '../design/motion'

/**
 * M3's flat linear progress indicator (a 4 px track with a stop dot at its end) for progress that
 * isn't live: an upload, a capacity. `value` from 0 to 1; null shows the track only. The wavy one
 * (`WavyProgress`) is for what is on now.
 */
export function LinearProgress({ value, label }: { value: number | null; label: string }) {
  const percent = value === null ? 0 : Math.round(Math.max(0, Math.min(1, value)) * 100)
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : percent}
      className="relative flex h-1 w-full items-center gap-1"
    >
      <m.span
        className="h-1 flex-none rounded-full bg-primary"
        initial={false}
        animate={{ width: `calc(${percent}% - ${percent > 0 ? 2 : 0}px)` }}
        transition={springs.spatialFast}
      />
      <span className="h-1 min-w-0 flex-1 rounded-full bg-secondary-container" />
      <span aria-hidden="true" className="absolute right-0 size-1 rounded-full bg-primary" />
    </div>
  )
}
