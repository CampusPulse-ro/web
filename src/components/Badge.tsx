/**
 * M3's large badge: an unread count on an icon (the Messages destination, the bell), in `error`;
 * "99+" past 99. The count is read out by its owner's label, so this is hidden from screen
 * readers. Numbers change without a bounce (`courses-ux/08` §8.11).
 */
export function Badge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute top-0 left-1/2 grid h-4 min-w-4 place-items-center rounded-full bg-error px-1 text-label-s text-on-error tabular-nums ${className ?? 'ml-1.5'}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}
