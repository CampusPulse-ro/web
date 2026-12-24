import { useEffect, useMemo, useState } from 'react'
import { shownAs, type Shown } from './shownAs'

/** Revocations waiting a moment, so a remount with the same blob (React's development double
 * mount) keeps its URL. */
const revoking = new Map<string, number>()

/** An object URL for a blob, revoked once nothing shows it. */
function useObjectUrl(blob: Blob | null): string | null {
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

/**
 * The address of a picture, a sound or a film that the page holds, for its element; null while there is
 * none. An SVG gets a `data:` address: opened by itself it is a page, and that way it is nobody's.
 */
export function useShownUrl(blob: Blob | null, kind: Shown | null, name: string): string | null {
  const shown = useMemo(() => (blob && kind ? shownAs(blob, kind, name) : null), [blob, kind, name])
  const svg = shown?.type === 'image/svg+xml' ? shown : null
  const objectUrl = useObjectUrl(svg ? null : shown)
  const [drawn, setDrawn] = useState<{ blob: Blob; url: string } | null>(null)
  useEffect(() => {
    if (!svg) return
    const reader = new FileReader()
    reader.onload = () => setDrawn({ blob: svg, url: String(reader.result) })
    reader.readAsDataURL(svg)
    return () => reader.abort()
  }, [svg])
  return svg ? (drawn?.blob === svg ? drawn.url : null) : objectUrl
}
