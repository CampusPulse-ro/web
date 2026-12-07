import { useEffect, useMemo } from 'react'

/** Revocations waiting a moment, so a remount with the same blob (React's development double
 * mount) keeps its URL. */
const revoking = new Map<string, number>()

/** An object URL for a blob, revoked once nothing shows it. */
export function useObjectUrl(blob: Blob | null): string | null {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob])
  useEffect(() => {
    if (!url) return
    window.clearTimeout(revoking.get(url))
    revoking.delete(url)
    return () => {
      revoking.set(
        url,
        window.setTimeout(() => {
          URL.revokeObjectURL(url)
          revoking.delete(url)
        }, 1000),
      )
    }
  }, [url])
  return url
}
