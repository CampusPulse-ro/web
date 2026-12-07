/** A placeholder block while something loads for the first time (no spinner): it pulses slowly. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={`cp-skel ${className ?? ''}`} />
}
