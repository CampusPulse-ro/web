import { useLocation } from 'react-router-dom'
import type { CellVariant } from './cells'

/**
 * Temporary switches for comparing two designs on the preview, until Sebastian picks one (then
 * the other goes, with this file): `?transition=cells` animates only the cells between Today and
 * Week (prototype D), the default animates the whole calendar; `?cells=d` shows D's raised cells
 * as they were, the default the refined ones. A choice in the address is kept for the visit.
 */
export type CalendarTransition = 'calendar' | 'cells'

function option<T extends string>(
  search: string,
  key: string,
  values: readonly T[],
  fallback: T,
): T {
  const storageKey = `campuspulse.compare.${key}`
  const asked = new URLSearchParams(search).get(key)
  if (asked && (values as readonly string[]).includes(asked)) {
    try {
      sessionStorage.setItem(storageKey, asked)
    } catch {
      // storage blocked: the choice lasts while it is in the address
    }
    return asked as T
  }
  try {
    const kept = sessionStorage.getItem(storageKey)
    if (kept && (values as readonly string[]).includes(kept)) return kept as T
  } catch {
    // storage blocked
  }
  return fallback
}

export function useCompareOptions(): { transition: CalendarTransition; cellVariant: CellVariant } {
  const { search } = useLocation()
  return {
    transition: option(search, 'transition', ['calendar', 'cells'] as const, 'calendar'),
    cellVariant: option(search, 'cells', ['plus', 'd'] as const, 'plus'),
  }
}
