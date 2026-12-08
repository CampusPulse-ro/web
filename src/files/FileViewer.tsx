import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { Banner } from '../components/Banner'
import { Icon } from '../components/Icon'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { IconButton } from '../components/IconButton'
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
import { SaveButton } from './SaveButton'
import { useFileSource } from './useFileSource'
import type { ConvertedPdf } from './usePreview'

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
  const [slow, setSlow] = useState(false)
  /** A converted PDF on show (office files): its own download, and the header says so. */
  const [converted, setConverted] = useState<ConvertedPdf | null>(null)
  const from = FROM_APP[info.name.split('.').pop()?.toLowerCase() ?? '']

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
          {source.state === 'ready' && source.fromDevice && (
            <p className="m-0 mt-0.5 flex items-center gap-1 text-label-m text-on-surface-variant">
              <Icon name="cloudDone" size={16} />
              {device?.saved ? t('file.fromDeviceSaved') : t('file.fromDevice')}
            </p>
          )}
        </div>
        <IconButton
          icon="download"
          label={t('file.downloadNamed', { name: info.name })}
          onClick={download}
        />
        {converted && (
          <IconButton
            icon="pictureAsPdf"
            label={t('file.downloadPdf')}
            onClick={() => void converted.download().catch(() => snack(t('file.downloadFailed')))}
          />
        )}
        <SaveButton info={info} />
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
        className={`relative overflow-hidden rounded-lg bg-surface-container-lowest ${
          TALL.has(kind) && (shows || kind === 'office') ? 'h-[max(22rem,calc(100dvh-15rem))]' : ''
        }`}
      >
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
              <LoadError onRetry={() => setAttempt((n) => n + 1)}>{t('file.unreadable')}</LoadError>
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
      </div>
    </div>
  )
}

/**
 * A file this tab has never seen named (a panel opened from a copied link): named from the file
 * itself first, then shown.
 */
export function UnnamedFile({
  fileId,
  heading,
  titleId,
}: {
  fileId: string
  heading: boolean
  titleId?: string
}) {
  const { t } = useTranslation()
  const [info, setInfo] = useState<FileInfo | 'failed' | 'gone' | 'offline' | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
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
  }, [fileId, attempt])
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
