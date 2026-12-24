import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { LoadError, NothingSaved } from '../../components/LoadStates'
import { LoadingIndicator } from '../../components/Shape'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { extensionOf } from '../../activities/assign/files'
import type { FileInfo } from '../meta'
import type { ConversionEnd } from '../preview'
import {
  previewKey,
  usePreview,
  useReportConverted,
  type ConvertedPdf,
  type PreviewState,
} from '../usePreview'
import { SheetView } from './SheetView'
import { DocxView } from './DocxView'
import { PdfView } from './PdfView'

/** Past this long in the queue or converting, the wait says so and offers the download. */
const SLOW_MS = 20_000

const SLIDES = new Set(['.ppt', '.pptx', '.odp'])

/** Presentations show one slide at a time; documents as pages. */
const isSlides = (name: string) => SLIDES.has(extensionOf(name))

/** Whether a wait has gone on past SLOW_MS (from when it started). */
function useSlow(state: PreviewState) {
  const [slowFrom, setSlowFrom] = useState<number | null>(null)
  const since = state.phase === 'waiting' ? state.since : null
  useEffect(() => {
    if (since === null) return
    const timer = window.setTimeout(
      () => setSlowFrom(since),
      Math.max(0, since + SLOW_MS - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [since])
  return since !== null && slowFrom === since
}

/** The converter's end in words (`courses-ux/04` §4.3 table). */
function useEndText() {
  const { t } = useTranslation()
  return (end: ConversionEnd) =>
    end.state === 'unsupported'
      ? end.reason === 'passwordProtected'
        ? t('file.passwordProtected')
        : end.reason === 'tooBig'
          ? t('file.tooBigToPreview')
          : t('file.failed')
      : end.state === 'unavailable' || end.state === 'limit'
        ? t('file.previewsOff')
        : t('file.failed')
}

/**
 * An office file the browser can't draw (Word 97, OpenDocument, RTF, PowerPoint): CampusPulse's
 * converter makes a PDF of it (`courses-ux/04` §4.3), shown in the PDF viewer (presentations one
 * slide at a time). Until then the wait, with its place in the queue and Download instead; an
 * end the converter can't get past says why, with Download.
 */
export function ConvertedView({
  info,
  onDownload,
  onConverted,
}: {
  info: FileInfo
  onDownload: () => void
  /** The header hears while the PDF is shown (Download the PDF, "converted from"). */
  onConverted?: (pdf: ConvertedPdf | null) => void
}) {
  const { t } = useTranslation()
  const [attempt, setAttempt] = useState(0)
  const { state, keep } = usePreview(info, true, attempt)
  useReportConverted(info, state, true, onConverted)
  const slow = useSlow(state)
  const endText = useEndText()
  const slides = isSlides(info.name)
  const [readySaid, setReadySaid] = useState(false)
  const waited = useRef(false)
  // The end of a wait the student watched is announced once ("Slides ready").
  useEffect(() => {
    if (state.phase === 'waiting') waited.current = true
    if (state.phase !== 'ready' || !waited.current) return
    const timer = window.setTimeout(() => setReadySaid(true), 0)
    return () => window.clearTimeout(timer)
  }, [state.phase])

  if (state.phase === 'ready')
    return (
      <>
        {readySaid && (
          <VisuallyHidden live>
            {slides ? t('file.slidesReady') : t('file.docReady')}
          </VisuallyHidden>
        )}
        <PdfView
          fileId={previewKey(info.fileId)}
          url={state.url}
          blob={state.blob}
          onBytes={state.url ? keep : undefined}
          onDownload={onDownload}
          slides={slides}
        />
      </>
    )
  if (state.phase === 'error')
    return (
      <div className="p-4">
        {state.offline ? (
          <NothingSaved onRetry={() => setAttempt((n) => n + 1)}>
            {t('file.notOnDevice')}
          </NothingSaved>
        ) : (
          <LoadError onRetry={() => setAttempt((n) => n + 1)}>{t('file.previewFailed')}</LoadError>
        )}
      </div>
    )
  if (state.phase === 'ended')
    return (
      <div className="flex flex-col items-start gap-3 p-6">
        <Icon name="info" size={32} className="text-on-surface-variant" />
        <p className="m-0 text-body-l">{endText(state.end)}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="tonal" icon="download" onClick={onDownload}>
            {t('file.download')}
          </Button>
          {/* Off or busy passes: it can be asked again (failures and refusals stay). */}
          {(state.end.state === 'unavailable' || state.end.state === 'limit') && (
            <Button variant="text" icon="refresh" onClick={() => setAttempt((n) => n + 1)}>
              {t('file.retry')}
            </Button>
          )}
        </div>
      </div>
    )
  if (state.phase === 'starting')
    return (
      <div
        role="status"
        aria-label={t('file.loading')}
        className="grid h-full min-h-60 place-items-center"
      >
        <LoadingIndicator />
      </div>
    )
  const preparing = slides ? t('file.preparing.slides') : t('file.preparing.doc')
  return (
    <div className="flex h-full min-h-60 flex-col items-center justify-center gap-4 p-6 text-center">
      <LoadingIndicator />
      {/* Said once when the wait starts; the queue and "slow" lines are read when they change. */}
      <p role="status" className="m-0 max-w-[28rem] text-body-l">
        {preparing}
      </p>
      <p aria-live="polite" className="m-0 max-w-[28rem] text-body-m text-on-surface-variant">
        {slow
          ? t('file.slow')
          : state.state === 'queued' && state.position
            ? t('file.queued', { count: state.position })
            : null}
      </p>
      <Button variant="text" icon="download" onClick={onDownload}>
        {t('file.downloadInstead')}
      </Button>
    </div>
  )
}

/**
 * A Word document: the quick view at once, and the converter's exact layout when it's ready
 * (`courses-ux/04` §4.3). If the student hasn't scrolled the quick view by then, it switches by
 * itself; else **Show exact layout**. When the converter can't, the quick view stays; without a quick
 * view (`DocxView` gave up on it), it's the converter's alone.
 */
export function DocxExact({
  info,
  blob,
  onDownload,
  onConverted,
}: {
  info: FileInfo
  blob: Blob
  onDownload: () => void
  onConverted?: (pdf: ConvertedPdf | null) => void
}) {
  const { t } = useTranslation()
  const { state, keep } = usePreview(info)
  const [scrolled, setScrolled] = useState(false)
  const [chosen, setChosen] = useState<'quick' | 'exact' | null>(null)
  const [unreadable, setUnreadable] = useState(false)
  const ready = state.phase === 'ready'
  const exact = ready && !unreadable && (chosen === 'exact' || (chosen === null && !scrolled))
  useReportConverted(info, state, exact, onConverted)

  if (exact)
    return (
      <div className="flex h-full flex-col">
        <p className="m-0 flex flex-none flex-wrap items-center gap-2 border-b border-outline-variant px-4 py-1 text-body-s text-on-surface-variant">
          <Icon name="checkCircle" size={16} className="text-success" />
          <span className="flex-1">{t('file.exactLayout')}</span>
          <Button variant="text" size="sm" onClick={() => setChosen('quick')}>
            {t('file.showQuick')}
          </Button>
        </p>
        <div className="min-h-0 flex-1">
          <PdfView
            fileId={previewKey(info.fileId)}
            url={state.url}
            blob={state.blob}
            onBytes={state.url ? keep : undefined}
            onDownload={onDownload}
          />
        </div>
      </div>
    )
  // Without a quick view: the wait for the PDF, and the download when there is none.
  if (unreadable)
    return <ConvertedView info={info} onDownload={onDownload} onConverted={onConverted} />
  const note =
    state.phase === 'starting' || state.phase === 'waiting' ? (
      <p className="m-0 flex flex-none items-center gap-2 border-b border-outline-variant px-4 py-2 text-body-s text-on-surface-variant">
        <LoadingIndicator size={18} contained={false} />
        {t('file.quickViewPreparing')}
      </p>
    ) : ready ? (
      <p className="m-0 flex flex-none flex-wrap items-center gap-2 border-b border-outline-variant px-4 py-1 text-body-s text-on-surface-variant">
        <Icon name="info" size={16} />
        <span className="flex-1">{t('file.quickViewReady')}</span>
        <Button variant="tonal" size="sm" onClick={() => setChosen('exact')}>
          {t('file.showExact')}
        </Button>
      </p>
    ) : undefined
  return (
    <DocxView
      blob={blob}
      name={info.name}
      note={note}
      onScroll={() => setScrolled(true)}
      onFailed={() => setUnreadable(true)}
    />
  )
}

/**
 * A spreadsheet (XLSX, ODS): the browser's sheet view, and its **Print layout** from CampusPulse's
 * converter (`courses-ux/04` §4.3), the way it would print; **Sheet view** goes back.
 */
export function SheetWithPrint({
  info,
  blob,
  format,
  onDownload,
  onConverted,
}: {
  info: FileInfo
  blob: Blob
  format: 'xlsx' | 'xls' | 'ods'
  onDownload: () => void
  onConverted?: (pdf: ConvertedPdf | null) => void
}) {
  const { t } = useTranslation()
  const [print, setPrint] = useState(false)
  // A workbook the sheet view can't read (an older Excel, a protected one) shows its print layout.
  const [unreadable, setUnreadable] = useState(false)
  return (
    <div className="flex h-full flex-col">
      <p className="m-0 flex flex-none flex-wrap items-center gap-2 border-b border-outline-variant px-4 py-1 text-body-s text-on-surface-variant">
        <span className="flex-1">
          {unreadable
            ? t('file.sheetUnreadable')
            : print
              ? t('file.printLayoutLine')
              : t('file.sheetLine')}
        </span>
        {!unreadable && (
          <Button
            variant="text"
            size="sm"
            icon={print ? 'tableChart' : 'print'}
            onClick={() => setPrint(!print)}
          >
            {print ? t('file.sheetView') : t('file.printLayout')}
          </Button>
        )}
      </p>
      <div className="min-h-0 flex-1">
        {print || unreadable ? (
          <ConvertedView info={info} onDownload={onDownload} onConverted={onConverted} />
        ) : (
          <SheetView
            blob={blob}
            name={info.name}
            format={format}
            onFailed={() => setUnreadable(true)}
          />
        )}
      </div>
    </div>
  )
}
