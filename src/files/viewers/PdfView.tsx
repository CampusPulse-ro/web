import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { EventBus, PDFFindController, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { MenuButton } from '../../components/Menu'
import { LoadingIndicator } from '../../components/Shape'
import { loadPdfJs } from './pdfjs'

/** pdf.js asks for ranges this big: few requests while a short-lived link lasts. */
const RANGE_CHUNK = 2 * 1024 * 1024

const pageKey = (fileId: string) => `campuspulse.files.page.${fileId}`

type FindState = { query: string; current: number; total: number; notFound: boolean }

/**
 * A PDF (`courses-ux/04` §4.2): pdf.js reading it by ranges through its link (or from the device),
 * pages one under the other, selectable text and working links; the toolbar floats at the bottom:
 * page n of N, zoom (fit width, fit page, steps; `+` `-` `0`), find (Ctrl+F in the viewer, Enter
 * and Shift+Enter, "3 of 12"). The page is remembered per file ("Back to page 14"). Once read
 * whole, its bytes are handed to `onBytes` (the device keeps them).
 */
export function PdfView({
  fileId,
  url,
  blob,
  onBytes,
  onDownload,
}: {
  fileId: string
  url: string | null
  blob: Blob | null
  onBytes?: (blob: Blob) => void
  onDownload: () => void
}) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<PDFViewer | null>(null)
  const busRef = useRef<EventBus | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'password' | 'failed'>('loading')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [scale, setScale] = useState(1)
  const [resumed, setResumed] = useState<number | null>(null)
  const [find, setFind] = useState<FindState | null>(null)
  const findInput = useRef<HTMLInputElement>(null)
  const onBytesRef = useRef(onBytes)
  useEffect(() => {
    onBytesRef.current = onBytes
  })

  // pdf.js makes every page's text and annotation layers tab stops (two a page: hundreds in a
  // handbook). The pages area itself is one stop that scrolls with the arrows; screen readers
  // still read the text in browse mode (#103).
  useEffect(() => {
    const element = container.current
    if (!element) return
    const untab = () => {
      for (const layer of element.querySelectorAll<HTMLElement>(
        '.textLayer[tabindex], .annotationEditorLayer[tabindex]',
      ))
        // Only when it isn't already: setting it again would wake the observer again.
        if (layer.tabIndex !== -1) layer.tabIndex = -1
    }
    const observer = new MutationObserver(untab)
    observer.observe(element, { subtree: true, childList: true, attributeFilter: ['tabindex'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = container.current
    if (!element) return
    let cancelled = false
    let document: PDFDocumentProxy | null = null
    let destroy: (() => void) | null = null
    void (async () => {
      const { pdfjs, viewer: components } = await loadPdfJs()
      if (cancelled) return
      const eventBus = new components.EventBus()
      const linkService = new components.PDFLinkService({
        eventBus,
        externalLinkTarget: components.LinkTarget.BLANK,
        externalLinkRel: 'noopener noreferrer',
      })
      const findController: PDFFindController = new components.PDFFindController({
        eventBus,
        linkService,
      })
      const viewer = new components.PDFViewer({
        container: element,
        eventBus,
        linkService,
        findController,
      })
      linkService.setViewer(viewer)
      viewerRef.current = viewer
      busRef.current = eventBus
      const remembered = Number(localStorage.getItem(pageKey(fileId))) || 0
      eventBus.on('pagesinit', () => {
        viewer.currentScaleValue = 'page-width'
        if (remembered > 1 && remembered <= viewer.pagesCount) {
          viewer.currentPageNumber = remembered
          setResumed(remembered)
        }
      })
      eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => {
        setPage(pageNumber)
        try {
          if (pageNumber > 1) localStorage.setItem(pageKey(fileId), String(pageNumber))
          else localStorage.removeItem(pageKey(fileId))
        } catch {
          // storage blocked: the page isn't remembered
        }
      })
      eventBus.on('scalechanging', ({ scale: next }: { scale: number }) => setScale(next))
      const onMatches = ({
        matchesCount,
        state: findState,
      }: {
        matchesCount?: { current: number; total: number }
        state?: number
      }) =>
        setFind((current) =>
          current
            ? {
                ...current,
                current: matchesCount?.current ?? current.current,
                total: matchesCount?.total ?? current.total,
                notFound: findState === 1,
              }
            : current,
        )
      eventBus.on('updatefindmatchescount', onMatches)
      eventBus.on('updatefindcontrolstate', onMatches)

      const task = pdfjs.getDocument(
        blob
          ? { data: new Uint8Array(await blob.arrayBuffer()) }
          : { url: url ?? '', rangeChunkSize: RANGE_CHUNK, withCredentials: false },
      )
      destroy = () => void task.destroy()
      try {
        document = await task.promise
      } catch (error) {
        if (cancelled) return
        setState((error as { name?: string }).name === 'PasswordException' ? 'password' : 'failed')
        return
      }
      if (cancelled) return
      viewer.setDocument(document)
      linkService.setDocument(document, null)
      setPages(document.numPages)
      setState('ready')
      // Read whole by now or soon: the device keeps it.
      if (!blob)
        void document
          .getDownloadInfo()
          .then(() => document?.getData())
          .then((data) => {
            if (data && !cancelled)
              onBytesRef.current?.(new Blob([data as BlobPart], { type: 'application/pdf' }))
          })
          .catch(() => undefined)
    })().catch(() => {
      if (!cancelled) setState('failed')
    })
    return () => {
      cancelled = true
      viewerRef.current = null
      busRef.current = null
      destroy?.()
    }
  }, [fileId, url, blob])

  const runFind = (query: string, again: boolean, previous = false) => {
    busRef.current?.dispatch('find', {
      source: null,
      type: again ? 'again' : '',
      query,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: previous,
      matchDiacritics: false,
    })
  }
  const openFind = () => {
    setFind((current) => current ?? { query: '', current: 0, total: 0, notFound: false })
    window.setTimeout(() => findInput.current?.focus({ preventScroll: true }), 0)
  }
  const zoom = (value: 'page-width' | 'page-fit' | number) => {
    const viewer = viewerRef.current
    if (!viewer) return
    if (typeof value === 'number') viewer.currentScale = value
    else viewer.currentScaleValue = value
  }
  const step = (direction: 1 | -1) => {
    const viewer = viewerRef.current
    if (!viewer) return
    if (direction > 0) viewer.increaseScale()
    else viewer.decreaseScale()
  }
  const goTo = (n: number) => {
    const viewer = viewerRef.current
    if (viewer && n >= 1 && n <= viewer.pagesCount) viewer.currentPageNumber = n
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      openFind()
      return
    }
    if ((event.target as Element).closest('input')) return
    if (event.key === '+' || event.key === '=') step(1)
    else if (event.key === '-') step(-1)
    else if (event.key === '0') zoom('page-width')
    else return
    event.preventDefault()
  }

  return (
    <div className="relative h-full" onKeyDown={onKeyDown}>
      <div
        ref={container}
        tabIndex={0}
        role="region"
        aria-label={t('file.pdfPages')}
        className="cp-pdf cp-focus-inset absolute inset-0 overflow-auto bg-surface-container-lowest"
      >
        <div className="pdfViewer" />
      </div>

      {state === 'loading' && (
        <div className="absolute inset-0 grid place-items-center">
          <LoadingIndicator label={t('file.loading')} />
        </div>
      )}
      {(state === 'failed' || state === 'password') && (
        <div className="absolute inset-0 flex flex-col items-start gap-3 bg-surface-container-low p-6">
          <p className="m-0 text-body-l">
            {state === 'password' ? t('file.pdfPassword') : t('file.unreadable')}
          </p>
          <Button variant="tonal" icon="download" onClick={onDownload}>
            {t('file.download')}
          </Button>
        </div>
      )}

      {resumed !== null && (
        <div className="absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full bg-surface-container-high py-1 pr-1 pl-4 text-body-m whitespace-nowrap shadow-elevation-2">
          {t('file.backToPage', { page: resumed })}
          <Button
            variant="text"
            size="sm"
            onClick={() => {
              goTo(1)
              setResumed(null)
            }}
          >
            {t('file.startOver')}
          </Button>
          <IconButton icon="close" label={t('file.dismiss')} onClick={() => setResumed(null)} />
        </div>
      )}

      {find && (
        <div className="cp-search absolute top-3 right-3 z-10 flex items-center gap-1 rounded-full bg-surface-container-high py-1 pr-1 pl-4 shadow-elevation-2">
          <Icon name="search" size={18} className="text-on-surface-variant" />
          <input
            ref={findInput}
            type="search"
            aria-label={t('file.find')}
            placeholder={t('file.find')}
            value={find.query}
            onChange={(event) => {
              const query = event.target.value
              setFind({ query, current: 0, total: 0, notFound: false })
              runFind(query, false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                runFind(find.query, true, event.shiftKey)
              } else if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setFind(null)
                runFind('', false)
                container.current?.focus()
              }
            }}
            className="w-36 bg-transparent text-body-m outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          <span
            role="status"
            className="min-w-14 text-center text-label-m text-on-surface-variant tabular-nums"
          >
            {find.query
              ? find.notFound || find.total === 0
                ? t('file.findNone')
                : t('file.findCount', { current: find.current, total: find.total })
              : ''}
          </span>
          <IconButton
            icon="keyboardArrowUp"
            label={t('file.findPrevious')}
            onClick={() => runFind(find.query, true, true)}
          />
          <IconButton
            icon="keyboardArrowDown"
            label={t('file.findNext')}
            onClick={() => runFind(find.query, true)}
          />
          <IconButton
            icon="close"
            label={t('file.findClose')}
            onClick={() => {
              setFind(null)
              runFind('', false)
            }}
          />
        </div>
      )}

      {state === 'ready' && (
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-surface-container-high p-1 shadow-elevation-2">
          <IconButton
            icon="chevronLeft"
            label={t('file.previousPage')}
            onClick={() => goTo(page - 1)}
          />
          <label className="flex items-center gap-1 text-label-l tabular-nums">
            <span className="sr-only">{t('file.page')}</span>
            <input
              key={page}
              defaultValue={page}
              inputMode="numeric"
              aria-label={t('file.pageOf', { total: pages })}
              className="w-9 rounded-sm bg-surface-container-highest py-1 text-center outline-none focus:ring-2 focus:ring-primary"
              onKeyDown={(event) => {
                if (event.key === 'Enter') goTo(Number((event.target as HTMLInputElement).value))
              }}
              onBlur={(event) => goTo(Number(event.target.value))}
            />
            <span aria-hidden="true" className="whitespace-nowrap text-on-surface-variant">
              {`/ ${pages}`}
            </span>
          </label>
          <IconButton
            icon="chevronRight"
            label={t('file.nextPage')}
            onClick={() => goTo(page + 1)}
          />
          <span className="mx-1 h-6 w-px bg-outline-variant" />
          <IconButton icon="zoomOut" label={t('file.zoomOut')} onClick={() => step(-1)} />
          <MenuButton
            label={t('file.zoomMenu', { percent: Math.round(scale * 100) })}
            icon="aspectRatio"
            entries={[
              { label: t('file.fitWidth'), onSelect: () => zoom('page-width') },
              { label: t('file.fitPage'), onSelect: () => zoom('page-fit') },
              { label: '100 %', onSelect: () => zoom(1) },
              { label: '150 %', onSelect: () => zoom(1.5) },
              { label: '200 %', onSelect: () => zoom(2) },
            ]}
          />
          <IconButton icon="zoomIn" label={t('file.zoomIn')} onClick={() => step(1)} />
          <span className="mx-1 h-6 w-px bg-outline-variant" />
          <IconButton icon="search" label={t('file.find')} onClick={openFind} />
        </div>
      )}
    </div>
  )
}
