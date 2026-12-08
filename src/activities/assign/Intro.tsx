import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, unwrap } from '../../api/client'
import { useCvActivity, type CvFileRef } from '../../api/useCampusVirtualActivities'
import { fileInfoOf, rememberFiles } from '../../files/meta'
import { useWorkspace } from '../../workspace/context'
import { fileRef } from '../refs'
import { apiBase } from '../../config'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useBytes } from '../../i18n/bytes'
import { FILE_ICON, kindOfFile } from './files'

/** Where the API points HTML at a Campus Virtual file: its proxy, which needs our token. */
const proxy = /^\/me\/campus-virtual\/files\/([0-9a-f-]{36})/i

/**
 * Campus Virtual's HTML, as the API sanitised it (no scripts, handlers, frames or forms), in our
 * type. Its images and file links point at the API's file proxy, which needs our token: images get
 * a short-lived link, and a file link opens in the file viewer. Other links open in a new tab. Long text shows six lines (or `lines`), then More.
 */
const CLAMP = { 2: 'line-clamp-2', 4: 'line-clamp-4', 6: 'line-clamp-6' } as const

export function HtmlContent({
  html,
  lines = 6,
  className,
  onElement,
}: {
  html: string
  /** Lines shown before More; null shows it all. */
  lines?: keyof typeof CLAMP | null
  className?: string
  /** The element the HTML is in, once it is (a quiz question puts its controls in its gaps). */
  onElement?: (element: HTMLDivElement | null) => void
}) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)

  useLayoutEffect(() => {
    const element = box.current
    if (element) setLong(element.scrollHeight > element.clientHeight + 4)
    onElement?.(element)
  }, [html, onElement])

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
  }, [html])

  return (
    <div className="flex flex-col items-start gap-1">
      <div
        ref={box}
        className={`cp-html min-w-0 self-stretch ${className ?? 'text-body-l'} ${
          open || lines === null ? '' : CLAMP[lines]
        }`}
        // Sanitised by the API (HtmlSanitizer: no scripts, event handlers, frames or forms).
        dangerouslySetInnerHTML={{ __html: html }}
        onClick={(event) => {
          const link = (event.target as Element).closest('a')
          const href = link?.getAttribute('href') ?? ''
          if (!link) return
          event.preventDefault()
          const id = proxy.exec(href)?.[1]?.toLowerCase()
          if (id) {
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
          } else if (/^(https?:|mailto:)/i.test(href))
            window.open(href, '_blank', 'noopener,noreferrer')
        }}
      />
      {(long || open) && (
        <Button
          variant="text"
          size="sm"
          className="-ml-3"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t('intro.less') : t('intro.more')}
        </Button>
      )}
    </div>
  )
}

/** An instruction file: opens in the file viewer, a panel of its own. */
export function FileRow({ file }: { file: CvFileRef }) {
  const bytes = useBytes()
  const ws = useWorkspace()
  return (
    <li>
      <button
        type="button"
        className="cp-state flex w-full items-center gap-3 rounded-md bg-surface-container-high px-3 py-2.5 text-left"
        data-panel-origin={fileRef(file.fileId)}
        onClick={(event) => {
          rememberFiles([file])
          ws.open(fileRef(file.fileId), event.currentTarget)
        }}
      >
        <Icon
          name={FILE_ICON[kindOfFile(file.name)]}
          size={20}
          className="text-on-surface-variant"
        />
        <span className="min-w-0 flex-1 truncate text-body-m">{file.name}</span>
        {file.size !== null && (
          <span className="text-body-s text-on-surface-variant tabular-nums">
            {bytes(file.size)}
          </span>
        )}
        <Icon name="chevronRight" size={18} className="text-on-surface-variant" />
      </button>
    </li>
  )
}

/** What the teacher wrote and attached: the activity's intro, then its files. */
export function Intro({ cmid }: { cmid: number }) {
  const { t } = useTranslation()
  const activity = useCvActivity(cmid)
  const data = activity.data
  if (!data || (!data.descriptionHtml && data.files.length === 0)) return null
  return (
    <section aria-label={t('intro.label')} className="flex flex-col gap-3">
      {data.descriptionHtml && <HtmlContent html={data.descriptionHtml} />}
      {data.files.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t('intro.files')}>
          {data.files.map((file) => (
            <FileRow key={file.fileId} file={file} />
          ))}
        </ul>
      )}
    </section>
  )
}
