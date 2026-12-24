import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { openOutside } from '../../addresses'
import { Icon } from '../../components/Icon'
import { LoadingIndicator } from '../../components/Shape'
import { useViewerZoom } from '../zoom'
import { appKey, type FromFrame, type ToFrame } from './docxMessages'

/** Past this long without a drawn page, the quick view gives up. */
const GIVE_UP_MS = 15_000

/**
 * The frame's page: our drawing script, and nothing else that runs or loads. Its policy names that one
 * script by its hash; the pictures and fonts are the document's own, inside it.
 */
async function framePage(): Promise<string> {
  const { script, hash } = await import('virtual:document-frame')
  const policy = `default-src 'none'; script-src '${hash}'; style-src 'unsafe-inline'; img-src data:; font-src data:`
  return `<!doctype html>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${policy}" />
<meta name="color-scheme" content="dark" />
<style>
  html, body { height: 100%; margin: 0; }
  body { font-family: sans-serif; }
  .pages { height: 100%; overflow: auto; }
  .pages:focus-visible { outline: 3px solid #afc6ff; outline-offset: -3px; }
  .docx-wrapper { background: transparent !important; padding: 16px 0 48px !important; }
  .docx-wrapper > section.docx { margin-bottom: 16px !important; }
</style>
<body><script>${script}</script></body>`
}

/**
 * A Word document's quick view (`docx-preview`): close to the layout, not exact; the exact one comes with
 * CampusPulse's converter. It is drawn in a frame of its own (`docxFrame.ts`) that hasn't our origin: a
 * document finds no session there, no page of ours and nothing to load. The pages fill the canvas's
 * width, kept as it changes size, until the student zooms (#179). `note` replaces the line above it (the
 * converter's progress); `onScroll`: the student scrolled; `onFailed`: there is no quick view of this
 * one (it can't be read, is too big, or wasn't drawn in time).
 */
export function DocxView({
  blob,
  name,
  note,
  onScroll,
  onFailed,
}: {
  blob: Blob
  name: string
  note?: ReactNode
  onScroll?: () => void
  onFailed: () => void
}) {
  const { t } = useTranslation()
  const frame = useRef<HTMLIFrameElement>(null)
  const [page, setPage] = useState<string | null>(null)
  const [drawn, setDrawn] = useState(false)
  const latest = useRef({ onScroll, onFailed })
  useEffect(() => {
    latest.current = { onScroll, onFailed }
  })
  // A frame without an origin can only be written to as "whoever is there".
  const tell = (message: ToFrame, transfer: Transferable[] = []) =>
    frame.current?.contentWindow?.postMessage(message, '*', transfer)

  // What the frame says is the document's word too: no more is done for it than a student could do in it.
  useEffect(() => {
    let over = false
    let given = false
    const fail = () => {
      if (!over) latest.current.onFailed()
      over = true
    }
    const timer = window.setTimeout(fail, GIVE_UP_MS)
    const hear = (event: MessageEvent<FromFrame>) => {
      const element = frame.current
      if (over || !element || event.source !== element.contentWindow) return
      const said = event.data
      switch (said.type) {
        case 'here':
          // Once: what else could come to this frame has no business with the file.
          if (given) return
          given = true
          return void blob
            .arrayBuffer()
            .then((bytes) => tell({ type: 'draw', bytes }, [bytes]), fail)
        case 'drawn':
          window.clearTimeout(timer)
          return setDrawn(true)
        case 'failed':
          return fail()
        case 'scrolled':
          return latest.current.onScroll?.()
        case 'open':
          // Only when the student has just pressed something: the browser knows, not the frame.
          return navigator.userActivation?.isActive === false
            ? undefined
            : openOutside(String(said.address))
        // The rest as if it had been done on the frame: the panels, menus and the zoom hear it.
        case 'pressed':
          return void element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        case 'key': {
          const { key, shiftKey, ctrlKey } = said
          if (document.activeElement !== element || !appKey(key, ctrlKey)) return
          return void element.dispatchEvent(
            new KeyboardEvent('keydown', {
              key,
              shiftKey,
              ctrlKey,
              bubbles: true,
              cancelable: true,
            }),
          )
        }
        case 'wheel':
          return void element.dispatchEvent(
            new WheelEvent('wheel', {
              deltaY: said.deltaY,
              deltaMode: said.deltaMode,
              ctrlKey: true,
              bubbles: true,
              cancelable: true,
            }),
          )
      }
    }
    window.addEventListener('message', hear)
    void framePage().then((html) => {
      if (!over) setPage(html)
    }, fail)
    return () => {
      over = true
      window.clearTimeout(timer)
      window.removeEventListener('message', hear)
      setPage(null)
      setDrawn(false)
    }
  }, [blob])

  useViewerZoom(
    {
      zoomIn: () => tell({ type: 'zoom', step: 1 }),
      zoomOut: () => tell({ type: 'zoom', step: -1 }),
      reset: () => tell({ type: 'zoom', step: 0 }),
    },
    drawn,
  )

  return (
    <div className="flex h-full flex-col">
      {note ?? (
        <p className="m-0 flex flex-none items-center gap-2 border-b border-outline-variant px-4 py-2 text-body-s text-on-surface-variant">
          <Icon name="info" size={16} />
          {t('file.quickView')}
        </p>
      )}
      <div className="relative min-h-0 flex-1">
        {!drawn && (
          <div
            role="status"
            aria-label={t('file.loading')}
            className="absolute inset-0 grid place-items-center"
          >
            <LoadingIndicator />
          </div>
        )}
        {page !== null && (
          <iframe
            ref={frame}
            title={name}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={page}
            className={`absolute inset-0 size-full border-0 ${drawn ? '' : 'invisible'}`}
          />
        )}
      </div>
    </div>
  )
}
