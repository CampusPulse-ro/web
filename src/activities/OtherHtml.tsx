import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { openOutside } from '../addresses'
import { api, unwrap } from '../api/client'
import { apiBase } from '../config'
import { fileInfoOf, rememberFiles } from '../files/meta'
import { cleanHtml } from '../otherHtml'
import { useWorkspace } from '../workspace/context'
import { fileRef } from './refs'

/** Where the API points HTML at a Campus Virtual file: its proxy, which needs our token. */
const proxy = /^\/me\/campus-virtual\/files\/([0-9a-f-]{36})/i

/**
 * HTML that somebody else wrote, in our type and in its box: the only way it gets onto the page. It is
 * cleaned here once more (`cleanHtml`). Its images and file links point at the API's file proxy, which
 * needs our token: images get a short-lived link, and a file opens in the file viewer. Other links open
 * in a new tab. `inline`: a part of a line (a choice's text), so a `span`.
 */
export function OtherHtml({
  html,
  inline = false,
  className,
  style,
}: {
  html: string
  inline?: boolean
  className?: string
  style?: CSSProperties
}) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const box = useRef<HTMLElement | null>(null)
  const clean = useMemo(() => ({ __html: cleanHtml(html) }), [html])

  // Images: a short-lived link each (one request for all of them).
  useEffect(() => {
    const element = box.current
    if (!element) return
    const images = [...element.querySelectorAll<HTMLImageElement>('img')].filter((image) =>
      proxy.test(image.getAttribute('src') ?? ''),
    )
    const ids = [
      ...new Set(images.map((image) => proxy.exec(image.getAttribute('src') ?? '')?.[1])),
    ]
      .filter((id): id is string => !!id)
      .slice(0, 100)
    if (ids.length === 0) return
    let cancelled = false
    void api
      .POST('/me/campus-virtual/files/links', { body: { fileIds: ids } })
      .then((answer) => {
        if (cancelled) return
        const links = new Map(unwrap(answer).links.map((link) => [link.fileId, link.url]))
        for (const image of images) {
          const id = proxy.exec(image.getAttribute('src') ?? '')?.[1]
          const url = id ? links.get(id) : undefined
          if (url) image.src = `${apiBase}${url}`
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [clean])

  const Tag = inline ? 'span' : 'div'
  return (
    <Tag
      ref={(element: HTMLElement | null) => {
        box.current = element
      }}
      className={`cp-html ${className ?? ''}`}
      style={style}
      dangerouslySetInnerHTML={clean}
      onClick={(event) => {
        const link = (event.target as Element).closest('a')
        const href = link?.getAttribute('href') ?? ''
        if (!link) return
        event.preventDefault()
        const id = proxy.exec(href)?.[1]?.toLowerCase()
        if (!id) return openOutside(href)
        // Named by its link's text when this tab hasn't seen it listed.
        if (!fileInfoOf(id))
          rememberFiles([
            {
              fileId: id,
              name: link.textContent?.trim() || t('file.untitled'),
              mimeType: null,
              size: null,
              modifiedAt: null,
            },
          ])
        ws.open(fileRef(id), link)
      }}
    />
  )
}
