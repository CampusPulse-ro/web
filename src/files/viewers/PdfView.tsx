import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { EventBus, PDFFindController, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { MenuButton } from '../../components/Menu'
import { useViewerZoom } from '../zoom'
import { PagePlaceholder } from './PagePlaceholder'
import { rememberShape } from './pageShape'
import { loadPdfJs } from './pdfjs'
import { openOutside, openOwnFile } from '../../addresses'

/** pdf.js asks for ranges this big: few requests while a short-lived link lasts. */
const RANGE_CHUNK = 2 * 1024 * 1024

const pageKey = (fileId: string) => `campuspulse.files.page.${fileId}`

type FindState = { query: string; current: number; total: number; notFound: boolean }

/** A bookmark of the PDF's outline (pdf.js `getOutline`), with its children. */
interface OutlineNode {
  title: string
  dest: string | unknown[] | null
  url: string | null
  items: OutlineNode[]
}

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
  slides = false,
}: {
  fileId: string
  url: string | null
  blob: Blob | null
  onBytes?: (blob: Blob) => void
  onDownload: () => void
  /** A presentation converted to PDF: one slide at a time, the whole slide in view. */
  slides?: boolean
}) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<PDFViewer | null>(null)
  const busRef = useRef<EventBus | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'password' | 'failed'>('loading')
  const [laid, setLaid] = useState(false)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [scale, setScale] = useState(1)
  const [resumed, setResumed] = useState<number | null>(null)
  const [find, setFind] = useState<FindState | null>(null)
  const findInput = useRef<HTMLInputElement>(null)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const linksRef = useRef<{ goToDestination: (dest: string | unknown[]) => unknown } | null>(null)
  const [outline, setOutline] = useState<OutlineNode[] | null>(null)
  const [showOutline, setShowOutline] = useState(false)
  const outlineList = useRef<HTMLUListElement>(null)
  const [printing, setPrinting] = useState(false)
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
      linksRef.current = linkService
      const remembered = Number(localStorage.getItem(pageKey(fileId))) || 0
      eventBus.on('pagesinit', () => {
        if (slides) viewer.scrollMode = components.ScrollMode.PAGE
        viewer.currentScaleValue = slides ? 'page-fit' : 'page-width'
        if (remembered > 1 && remembered <= viewer.pagesCount) {
          viewer.currentPageNumber = remembered
          setResumed(remembered)
        }
        const first = viewer.getPageView(0) as { width: number; height: number } | undefined
        if (first?.height) rememberShape(fileId, first.width / first.height)
        setLaid(true)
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
      docRef.current = document
      setPages(document.numPages)
      setState('ready')
      // Its bookmarks, when it has any (the Outline in the toolbar's menu).
      void document
        .getOutline()
        .then((items) => {
          if (!cancelled && items?.length) setOutline(items as unknown as OutlineNode[])
        })
        .catch(() => undefined)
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
      linksRef.current = null
      docRef.current = null
      setOutline(null)
      setShowOutline(false)
      destroy?.()
      setLaid(false)
    }
  }, [fileId, url, blob, slides])

  // The outline takes focus when it opens (its first bookmark).
  useEffect(() => {
    if (showOutline) outlineList.current?.querySelector('button')?.focus()
  }, [showOutline])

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
  useViewerZoom(
    {
      zoomIn: () => step(1),
      zoomOut: () => step(-1),
      reset: () => zoom(slides ? 'page-fit' : 'page-width'),
    },
    state === 'ready',
  )

  // Fitted (width, page) it stays fitted as the canvas changes size: a panel docked, floated,
  // maximised or resized, the window too (#179). A chosen size stays as it is.
  useEffect(() => {
    const element = container.current
    if (!element || state !== 'ready') return
    let width = element.clientWidth
    let height = element.clientHeight
    const observer = new ResizeObserver(() => {
      const viewer = viewerRef.current
      if (!viewer || (element.clientWidth === width && element.clientHeight === height)) return
      width = element.clientWidth
      height = element.clientHeight
      const fit = viewer.currentScaleValue
      if (fit === 'page-width' || fit === 'page-fit' || fit === 'auto')
        viewer.currentScaleValue = fit
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [state])

  const goTo = (n: number) => {
    const viewer = viewerRef.current
    if (viewer && n >= 1 && n <= viewer.pagesCount) viewer.currentPageNumber = n
  }

  /** Goes to a bookmark; on a narrow canvas the outline gives the pages back. */
  const goToBookmark = (node: OutlineNode) => {
    if (node.url) openOutside(node.url)
    else if (node.dest) void linksRef.current?.goToDestination(node.dest)
    if ((container.current?.clientWidth ?? 0) < 600) {
      setShowOutline(false)
      container.current?.focus({ preventScroll: true })
    }
  }

  /**
   * Prints the PDF itself (not the page around it): its bytes in a hidden frame, the browser's
   * own print for that frame; where a browser won't, it opens in a tab to print from there.
   */
  const print = async () => {
    const pdf = docRef.current
    if (!pdf || printing) return
    setPrinting(true)
    try {
      const data = await pdf.getData()
      const href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/pdf' }))
      const frame = window.document.createElement('iframe')
      frame.setAttribute('aria-hidden', 'true')
      frame.tabIndex = -1
      Object.assign(frame.style, {
        position: 'fixed',
        right: '0',
        bottom: '0',
        width: '0',
        height: '0',
        border: '0',
      })
      frame.onload = () => {
        try {
          frame.contentWindow?.focus()
          frame.contentWindow?.print()
        } catch {
          openOwnFile(href)
        }
      }
      frame.src = href
      window.document.body.append(frame)
      // Long enough for the print dialog to have read it.
      window.setTimeout(() => {
        frame.remove()
        URL.revokeObjectURL(href)
      }, 60_000)
    } catch {
      // Not read whole (offline mid-way): Download still has it.
    } finally {
      setPrinting(false)
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      openFind()
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
      event.preventDefault()
      void print()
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
    <div className="@container relative h-full" onKeyDown={onKeyDown}>
      <div
        ref={container}
        tabIndex={0}
        role="region"
        aria-label={t('file.pdfPages')}
        className="cp-pdf cp-focus-inset absolute inset-0 overflow-auto bg-surface-container-lowest"
      >
        <div className="pdfViewer" />
      </div>

      {/* Until pdf.js has laid its pages out (a moment after the file is read). */}
      {!laid && (state === 'loading' || state === 'ready') && (
        <PagePlaceholder fileId={fileId} slides={slides} />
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

      {showOutline && outline && (
        <nav
          aria-label={t('file.outline')}
          className="absolute top-3 bottom-[4.25rem] left-3 z-20 flex w-72 max-w-[calc(100%-1.5rem)] flex-col rounded-lg bg-surface-container-high shadow-elevation-2"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            event.stopPropagation()
            setShowOutline(false)
            container.current?.focus({ preventScroll: true })
          }}
        >
          <div className="flex items-center gap-2 py-1 pr-1 pl-4">
            <h3 className="m-0 flex-1 text-title-s">{t('file.outline')}</h3>
            <IconButton
              icon="close"
              label={t('file.outlineClose')}
              onClick={() => {
                setShowOutline(false)
                container.current?.focus({ preventScroll: true })
              }}
            />
          </div>
          <ul ref={outlineList} className="m-0 list-none overflow-y-auto p-0 pb-2">
            <Bookmarks nodes={outline} depth={0} onPick={goToBookmark} />
          </ul>
        </nav>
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
          {/* The steps are in the file's top bar (#179); the fits and sizes here. */}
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
          <span className="mx-1 h-6 w-px bg-outline-variant" />
          <IconButton icon="search" label={t('file.find')} onClick={openFind} />
          <MenuButton
            label={t('file.pdfMore')}
            entries={[
              ...(outline
                ? [
                    {
                      label: t('file.outline'),
                      icon: 'toc' as const,
                      onSelect: () => setShowOutline(true),
                    },
                  ]
                : []),
              {
                label: t('file.print'),
                icon: 'print' as const,
                disabled: printing,
                onSelect: () => void print(),
              },
            ]}
          />
        </div>
      )}
    </div>
  )
}

/** The outline's bookmarks, nested; each one goes to its place in the PDF. */
function Bookmarks({
  nodes,
  depth,
  onPick,
}: {
  nodes: OutlineNode[]
  depth: number
  onPick: (node: OutlineNode) => void
}) {
  return nodes.map((node, index) => (
    <li key={`${depth}-${index}`}>
      <button
        type="button"
        className={`cp-state cp-focus-inset w-full rounded-sm py-2 pr-3 text-left text-body-m ${
          depth === 0 ? 'text-on-surface' : 'text-on-surface-variant'
        }`}
        style={{ paddingLeft: `${16 + depth * 16}px` }}
        onClick={() => onPick(node)}
      >
        {node.title}
      </button>
      {node.items.length > 0 && (
        <ul className="m-0 list-none p-0">
          <Bookmarks nodes={node.items} depth={depth + 1} onPick={onPick} />
        </ul>
      )}
    </li>
  ))
}
