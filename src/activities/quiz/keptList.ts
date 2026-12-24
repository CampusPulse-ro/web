/**
 * A short list kept in the browser's storage, the same in every tab and after a reload. Where the browser
 * keeps nothing: for as long as the page lives.
 */
export function keptList<Item>(key: string) {
  const none: Item[] = []
  const listeners = new Set<() => void>()
  let cache: { raw: string | null; value: Item[] } = { raw: null, value: none }
  let memory: string | null = null

  const emit = () => {
    for (const listener of listeners) listener()
  }

  /** The same array until something in it changes. */
  const read = (): Item[] => {
    let raw = memory
    try {
      raw ??= localStorage.getItem(key)
    } catch {
      // Only what the page keeps.
    }
    if (raw !== cache.raw) {
      let value = none
      try {
        const kept: unknown = JSON.parse(raw ?? '[]')
        // An older version kept something else.
        if (Array.isArray(kept)) value = kept as Item[]
      } catch {
        // Unreadable: as nothing.
      }
      cache = { raw, value }
    }
    return cache.value
  }

  const write = (items: Item[]) => {
    const raw = items.length > 0 ? JSON.stringify(items) : null
    if (raw === cache.raw) return
    memory = null
    try {
      if (raw === null) localStorage.removeItem(key)
      else localStorage.setItem(key, raw)
    } catch {
      memory = raw
    }
    emit()
  }

  /** Hears of every change, from other tabs too. */
  const onChange = (listener: () => void) => {
    listeners.add(listener)
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) listener()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', onStorage)
    }
  }

  return { read, write, onChange, emit }
}
