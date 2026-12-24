import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { Banner } from '../components/Banner'
import { Icon } from '../components/Icon'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { IconButton } from '../components/IconButton'
import { MenuButton } from '../components/Menu'
import { LoadingIndicator } from '../components/Shape'
import { useSnackbar } from '../components/snackbarContext'
import { fileTypeOf } from '../courses/model'
import { useBytes } from '../i18n/bytes'
import { useDateTimeFormat } from '../i18n/format'
import { FileBody } from './FileBody'
import { useDeviceFile } from './device'
import { viewerOf } from './kinds'
import { downloadFile, fetchFileInfo, fileLink, saveBlob } from './links'
import { rememberFiles, type FileInfo } from './meta'
import { useFileSource } from './useFileSource'
import type { ConvertedPdf } from './usePreview'
import { PagePlaceholder } from './viewers/PagePlaceholder'
import { ZoomContext, type ZoomControl } from './zoom'

/** What a converted preview was made from, by the original's extension ("converted from Word"). */
const FROM_APP: Record<string, 'word' | 'powerpoint' | 'excel' | 'opendocument' | 'rtf'> = {
  doc: 'word',
  docx: 'word',
  ppt: 'powerpoint',
  pptx: 'powerpoint',
  xls: 'excel',
  xlsx: 'excel',
  odt: 'opendocument',
  odp: 'opendocument',
  ods: 'opendocument',
  rtf: 'rtf',
}

/** Viewers that take the canvas's height (they scroll inside); the others size to their content. */
const TALL = new Set([
  'pdf',
  'text',
  'markdown',
  'html',
  'csv',
  'sheet',
  'docx',
  'office',
  'archive',
  'image',
  'video',
])

/** Viewers that can zoom. */
const ZOOMED = new Set(['pdf', 'image', 'docx'])

/**
 * A Campus Virtual file in the app (`courses-ux/04`): its name, type, size and date, Download and
 * Save for offline, then the right viewer on a dark canvas. It reads from the device when it can
 * (offline too, saying so), else from Campus Virtual, and keeps what it read (Profile → Storage).
 * `heading`: the name as the view's own heading (a pane or a screen; a panel's header names it).
 */
export function FileViewer({
  info,
  heading = false,
  titleId,
}: {
  info: FileInfo
  heading?: boolean
  /** The heading's id in a phone screen (it names the screen and takes focus when it opens). */
  titleId?: string
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const format = useDateTimeFormat()
  const snack = useSnackbar()
  const kind = viewerOf(info.name, info.mimeType)
  const [attempt, setAttempt] = useState(0)
  const shows = kind !== 'office' && kind !== 'other'
  const { source, keep, freshUrl } = useFileSource(info, kind, attempt, shows)
  const fileId = info.fileId
  const link = useCallback(
    async (fresh: boolean) => (await fileLink(fileId, { fresh })).url,
    [fileId],
  )
  const device = useDeviceFile(info.fileId)
  // The device's index says so before the copy is read: the line is there from the start.
  const fromDevice =
    source.state === 'ready'
      ? source.fromDevice
      : source.state === 'loading' &&
        device !== null &&
        (!info.modifiedAt || device.modifiedAt === info.modifiedAt)
  const [slow, setSlow] = useState(false)
  /** A converted PDF on show (office files): its own download, and the header says so. */
  const [converted, setConverted] = useState<ConvertedPdf | null>(null)
  const from = FROM_APP[info.name.split('.').pop()?.toLowerCase() ?? '']

  // The viewer's zoom, if it has one (#179): the top bar's buttons, and Ctrl + / − / 0 and
  // Ctrl + wheel over the document zoom it instead of the browser's page.
  // The newest viewer that offers one has it (the Markdown view's source is a text view in it).
  const [zooms, setZooms] = useState<ZoomControl[]>([])
  const zoom = zooms.at(-1) ?? null
  const registerZoom = useCallback((control: ZoomControl) => {
    setZooms((all) => [...all, control])
    return () => setZooms((all) => all.filter((item) => item !== control))
  }, [])
  const canvas = useRef<HTMLDivElement>(null)
  useCanvasZoom(canvas, zoom)

  // The loading indicator only once a wait is noticeable.
  useEffect(() => {
    if (source.state !== 'loading') return
    const timer = window.setTimeout(() => setSlow(true), 400)
    return () => {
      window.clearTimeout(timer)
      setSlow(false)
    }
  }, [source.state])

  const download = () => {
    // From the device's own copy when that's what is shown (offline too).
    if (source.state === 'ready' && source.fromDevice && source.blob) {
      saveBlob(source.blob, info.name)
      return
    }
    void downloadFile(info.fileId).then((ok) => {
      if (!ok) snack(t('file.downloadFailed'))
    })
  }
  const type = fileTypeOf(info.name, info.mimeType)
  const meta = [
    t(`course.fileType.${type}`),
    info.size ? bytes(info.size) : null,
    info.modifiedAt
      ? t('file.updated', {
          date: format.custom(Date.parse(info.modifiedAt), {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }),
        })
      : null,
    converted && from ? t('file.convertedFrom', { app: t(`file.app.${from}`) }) : null,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    // Not a landmark of its own: the panel (or screen) around it is already named after the file.
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {heading && (
            <h2
              id={titleId}
              tabIndex={titleId ? -1 : undefined}
              className="m-0 text-title-l break-words outline-none"
            >
              {info.name}
            </h2>
          )}
          <p className="m-0 text-body-m text-on-surface-variant">{meta}</p>
          {fromDevice && (
            <p className="m-0 mt-0.5 flex items-center gap-1 text-label-m text-on-surface-variant">
              <Icon name="cloudDone" size={16} />
              {device?.saved ? t('file.fromDeviceSaved') : t('file.fromDevice')}
            </p>
          )}
        </div>
        {/* In their place from the start for what will have them, waiting for the viewer. */}
        {(zoom || (ZOOMED.has(kind) && source.state !== 'error')) && (
          <>
            <IconButton
              icon="zoomOut"
              label={t('file.zoomOut')}
              disabled={!zoom}
              onClick={zoom?.zoomOut}
            />
            <IconButton
              icon="zoomIn"
              label={t('file.zoomIn')}
              disabled={!zoom}
              onClick={zoom?.zoomIn}
            />
          </>
        )}
        {/* One Download (#181): to the device; a converted file offers its PDF beside it. Keeping
            files offline is the course's ⋮ menu. */}
        {converted ? (
          <MenuButton
            icon="download"
            label={t('file.download')}
            entries={[
              {
                label: t('file.downloadNamed', { name: info.name }),
                icon: 'download',
                onSelect: download,
              },
              {
                label: t('file.downloadPdf'),
                icon: 'pictureAsPdf',
                onSelect: () =>
                  void converted.download().catch(() => snack(t('file.downloadFailed'))),
              },
            ]}
          />
        ) : (
          <IconButton
            icon="download"
            label={t('file.downloadNamed', { name: info.name })}
            onClick={download}
          />
        )}
      </div>

      {source.state === 'ready' && source.older && info.modifiedAt && source.older.modifiedAt && (
        <Banner tone="info" icon="history">
          {t('file.olderVersion', {
            old: format.custom(Date.parse(source.older.modifiedAt), {
              day: 'numeric',
              month: 'short',
            }),
            new: format.custom(Date.parse(info.modifiedAt), { day: 'numeric', month: 'short' }),
          })}
        </Banner>
      )}

      <div
        ref={canvas}
        data-file-canvas=""
        className={`relative overflow-hidden rounded-lg bg-surface-container-lowest ${
          TALL.has(kind) && (shows || kind === 'office') ? 'h-[max(22rem,calc(100dvh-15rem))]' : ''
        }`}
      >
        <ZoomContext.Provider value={registerZoom}>
          {!shows ? (
            // Office files go to CampusPulse's converter; anything else gets its card.
            <FileBody
              kind={kind}
              name={info.name}
              fileId={info.fileId}
              info={info}
              blob={null}
              url={null}
              onDownload={download}
              onConverted={setConverted}
            />
          ) : source.state === 'loading' && kind === 'pdf' ? (
            <PagePlaceholder fileId={info.fileId} progress={source.progress} />
          ) : source.state === 'loading' ? (
            <div
              role="status"
              aria-label={t('file.loading')}
              className="grid h-full min-h-40 place-items-center"
            >
              {slow && (
                <div className="flex flex-col items-center gap-2">
                  <LoadingIndicator />
                  {source.progress !== null && (
                    <span className="text-label-m text-on-surface-variant tabular-nums">
                      {`${Math.round(source.progress * 100)} %`}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : source.state === 'error' ? (
            // The app's own forms (#115): offline, an error to try again, or gone for good.
            <div className="p-4">
              {source.reason === 'offline' ? (
                <NothingSaved onRetry={() => setAttempt((n) => n + 1)}>
                  {t('file.notOnDevice')}
                </NothingSaved>
              ) : source.reason === 'gone' ? (
                <p className="m-0 text-body-l text-on-surface-variant">{t('file.gone')}</p>
              ) : (
                <LoadError onRetry={() => setAttempt((n) => n + 1)}>
                  {t('file.unreadable')}
                </LoadError>
              )}
            </div>
          ) : (
            <FileBody
              kind={kind}
              name={info.name}
              fileId={info.fileId}
              blob={source.blob}
              url={source.url}
              freshUrl={freshUrl}
              link={link}
              onBytes={keep}
              onDownload={download}
              info={info}
              onConverted={setConverted}
            />
          )}
        </ZoomContext.Provider>
      </div>
    </div>
  )
}

/**
 * A panel's file: as this tab `known`s it, else (a panel opened from a copied link) named from the file
 * itself first, then shown.
 */
export function PanelFile({
  fileId,
  known,
  heading,
  titleId,
}: {
  fileId: string
  known: FileInfo | null
  heading: boolean
  titleId?: string
}) {
  const { t } = useTranslation()
  const [found, setInfo] = useState<FileInfo | 'failed' | 'gone' | 'offline' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const unnamed = known === null
  useEffect(() => {
    if (!unnamed) return
    let cancelled = false
    void fetchFileInfo(fileId)
      .then((found) => {
        rememberFiles([found])
        if (!cancelled) setInfo(found)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        // Gone only when Campus Virtual says so; offline and other failures can be tried again.
        setInfo(
          navigator.onLine === false
            ? 'offline'
            : (error instanceof ApiError && error.status === 404) ||
                (error instanceof Error && /HTTP 404/.test(error.message))
              ? 'gone'
              : 'failed',
        )
      })
    return () => {
      cancelled = true
    }
  }, [fileId, unnamed, attempt])
  const info = known ?? found
  const again = () => {
    setInfo(null)
    setAttempt((n) => n + 1)
  }
  if (info === 'gone')
    return <p className="m-0 py-2 text-body-l text-on-surface-variant">{t('file.gone')}</p>
  if (info === 'offline') return <NothingSaved onRetry={again} />
  if (info === 'failed') return <LoadError onRetry={again}>{t('file.unreadable')}</LoadError>
  if (!info)
    return (
      <div
        role="status"
        aria-label={t('file.loading')}
        className="grid min-h-40 place-items-center"
      >
        <LoadingIndicator />
      </div>
    )
  return <FileViewer info={info} heading={heading} titleId={titleId} />
}

/**
 * Ctrl (⌘) + / − / 0 and Ctrl + wheel (a trackpad's pinch too) zoom the document, not the page,
 * while focus is in the canvas or the pointer is over it (#179). With focus in another file's
 * canvas, that one gets the keys.
 */
function useCanvasZoom(canvas: RefObject<HTMLDivElement | null>, zoom: ZoomControl | null) {
  useEffect(() => {
    const element = canvas.current
    if (!element || !zoom) return
    let over = false
    let wheel = 0
    const enter = () => (over = true)
    const leave = () => (over = false)
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      // A mouse notch is about 100 px; a pinch sends many small ones: a step per 50.
      wheel += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      if (Math.abs(wheel) < 50) return
      if (wheel < 0) zoom.zoomIn()
      else zoom.zoomOut()
      wheel = 0
    }
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const active = document.activeElement
      const focusedHere = !!active && element.contains(active)
      const focusedOther = !focusedHere && !!active?.closest('[data-file-canvas]')
      if (!focusedHere && (!over || focusedOther)) return
      if (event.key === '+' || event.key === '=') zoom.zoomIn()
      else if (event.key === '-' || event.key === '_') zoom.zoomOut()
      else if (event.key === '0') zoom.reset()
      else return
      event.preventDefault()
    }
    element.addEventListener('pointerenter', enter)
    element.addEventListener('pointerleave', leave)
    element.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey, true)
    return () => {
      element.removeEventListener('pointerenter', enter)
      element.removeEventListener('pointerleave', leave)
      element.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [canvas, zoom])
}
