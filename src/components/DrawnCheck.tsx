import { m } from 'motion/react'

/** Prototype D's receipt check: drawn once, on `success`; under reduced motion it is just there. */
export function DrawnCheck({ size = 40 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full bg-success-container text-on-success-container"
      style={{ width: size, height: size }}
    >
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none">
        <m.path
          d="M5 12.5l4.5 4.5L19 7.5"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, ease: [0.2, 0, 0, 1], delay: 0.1 }}
        />
      </svg>
    </span>
  )
}
