import { api, unwrap } from '../api/client'
import { apiBase } from '../config'

/** A link is asked for again this long before it expires. */
const MARGIN_MS = 90_000

const links = new Map<string, { url: string; expiresAt: number }>()

function absolute(url: string): string {
  const base = apiBase || window.location.origin
  return new URL(url, base.endsWith('/') ? base : `${base}/`).toString()
}

/**
 * A link to one of the student's Campus Virtual files that works without our token for a few
 * minutes (`POST /me/campus-virtual/files/{fileId}/link`), for what can't send a header: pdf.js,
 * `<video>`, `<img>`, a download. Reused while it has a while left; `fresh` asks for a new one
 * (the old one was refused as expired). `download` adds `&download=true` (an attachment).
 */
export async function fileLink(
  fileId: string,
  { download = false, fresh = false }: { download?: boolean; fresh?: boolean } = {},
): Promise<{ url: string; expiresAt: number }> {
  let link = links.get(fileId)
  if (fresh || !link || link.expiresAt - Date.now() < MARGIN_MS) {
    const answer = unwrap(
      await api.POST('/me/campus-virtual/files/{fileId}/link', { params: { path: { fileId } } }),
    )
    link = { url: absolute(answer.url), expiresAt: Date.parse(answer.expiresAt) }
    links.set(fileId, link)
  }
  if (!download) return link
  const url = new URL(link.url)
  url.searchParams.set('download', 'true')
  return { url: url.toString(), expiresAt: link.expiresAt }
}

/** Forgets every link (sign-out: they name the account). */
export function forgetFileLinks() {
  links.clear()
}

/**
 * Downloads the original: a link with `&download=true` followed in this tab (the API answers it as
 * an attachment, so the page stays). False if no link could be made.
 */
export async function downloadFile(fileId: string): Promise<boolean> {
  try {
    const { url } = await fileLink(fileId, { download: true })
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.rel = 'noopener'
    anchor.click()
    return true
  } catch {
    return false
  }
}

/**
 * What a file is when this tab has never seen it named (a panel opened from a copied link): its
 * name, type and size from a one-byte range of it (the API exposes Content-Disposition and
 * Content-Range).
 */
export async function fetchFileInfo(fileId: string) {
  const { url } = await fileLink(fileId)
  const response = await fetch(url, { headers: { Range: 'bytes=0-0' } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  void response.body?.cancel()
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]
  const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1]
  const name = encoded ? decodeURIComponent(encoded) : (plain ?? 'file')
  const size = Number(/\/(\d+)$/.exec(response.headers.get('Content-Range') ?? '')?.[1]) || null
  return { fileId, name, mimeType: response.headers.get('Content-Type'), size, modifiedAt: null }
}

/** Saves bytes the page holds as a file: a link to an object URL, clicked. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
