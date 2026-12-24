import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { extensionOf } from '../activities/assign/files'
import { FILE_TYPE_ICON, fileTypeOf } from '../courses/model'
import type { ViewerKind } from './kinds'
import type { FileInfo } from './meta'
import { ArchiveView } from './viewers/ArchiveView'
import type { ConvertedPdf } from './usePreview'
import { ConvertedView, DocxExact, SheetWithPrint } from './viewers/ConvertedView'
import { DocxView } from './viewers/DocxView'
import { HtmlFileView } from './viewers/HtmlFileView'
import { ImageView } from './viewers/ImageView'
import { MarkdownView } from './viewers/MarkdownView'
import { MediaView } from './viewers/MediaView'
import { PdfView } from './viewers/PdfView'
import { SheetView } from './viewers/SheetView'
import { TextView } from './viewers/TextView'
import { useShownUrl } from './viewers/useObjectUrl'

/**
 * The right viewer for a file (`courses-ux/04` §4.1), on its source: the bytes (`blob`) or, for the
 * viewers that stream, a link (`url`). Fills the canvas it is put in.
 */
export function FileBody({
  kind,
  name,
  fileId,
  blob,
  url,
  freshUrl,
  link,
  onBytes,
  onDownload,
  info,
  onConverted,
}: {
  kind: ViewerKind
  name: string
  /** A Campus Virtual file (not an entry inside a zip): office files can be converted. */
  info?: FileInfo
  /** While a converted PDF is shown (the header's Download the PDF). */
  onConverted?: (pdf: ConvertedPdf | null) => void
  /** For what is remembered per file (a PDF's page, a video's time). */
  fileId: string
  blob: Blob | null
  url: string | null
  /** A new link when the one playing expired (video, audio). */
  freshUrl?: () => Promise<string>
  /** Links for a zip read by ranges. */
  link?: (fresh: boolean) => Promise<string>
  /** The bytes a streaming viewer ended up with (kept on the device). */
  onBytes?: (blob: Blob) => void
  onDownload: () => void
}) {
  const shown = kind === 'image' || kind === 'video' || kind === 'audio' ? kind : null
  const src = useShownUrl(blob, shown, name) ?? url
  // In an archive, where the converter can't help: the download for what a viewer gave up on.
  const [unreadable, setUnreadable] = useState<Blob | null>(null)
  if (blob && unreadable === blob)
    return <FileCard name={name} kind={kind} unreadable onDownload={onDownload} />
  switch (kind) {
    case 'pdf':
      return (
        <PdfView fileId={fileId} url={url} blob={blob} onBytes={onBytes} onDownload={onDownload} />
      )
    case 'image':
      return src ? <ImageView src={src} name={name} /> : null
    case 'video':
    case 'audio':
      return src ? (
        <MediaView
          key={src}
          fileId={fileId}
          name={name}
          src={src}
          audio={kind === 'audio'}
          freshUrl={blob ? null : (freshUrl ?? null)}
          onDownload={onDownload}
        />
      ) : null
    case 'text':
      return blob ? <TextView blob={blob} name={name} /> : null
    case 'markdown':
      return blob ? <MarkdownView blob={blob} name={name} /> : null
    case 'html':
      return blob ? <HtmlFileView blob={blob} name={name} /> : null
    case 'csv':
      return blob ? (
        <SheetView blob={blob} name={name} format="csv" onFailed={() => setUnreadable(blob)} />
      ) : null
    case 'sheet': {
      if (!blob) return null
      const ext = extensionOf(name)
      const format = ext === '.ods' ? 'ods' : ext === '.xls' ? 'xls' : 'xlsx'
      return info ? (
        <SheetWithPrint
          info={info}
          blob={blob}
          format={format}
          onDownload={onDownload}
          onConverted={onConverted}
        />
      ) : (
        <SheetView blob={blob} name={name} format={format} onFailed={() => setUnreadable(blob)} />
      )
    }
    case 'docx':
      if (!blob) return null
      return info ? (
        <DocxExact info={info} blob={blob} onDownload={onDownload} onConverted={onConverted} />
      ) : (
        <DocxView blob={blob} name={name} onFailed={() => setUnreadable(blob)} />
      )
    case 'office':
      return info ? (
        <ConvertedView info={info} onDownload={onDownload} onConverted={onConverted} />
      ) : (
        <FileCard name={name} kind={kind} onDownload={onDownload} />
      )
    case 'archive':
      return <ArchiveView blob={blob} link={blob ? null : (link ?? null)} name={name} />
    default:
      return <FileCard name={name} kind={kind} onDownload={onDownload} />
  }
}

/**
 * What CampusPulse can't show (yet): the file's type, why, and Download. Office files the browser
 * can't draw wait for CampusPulse's converter.
 */
export function FileCard({
  name,
  kind,
  unreadable = false,
  onDownload,
}: {
  name: string
  kind: ViewerKind
  /** Its viewer couldn't read this one. */
  unreadable?: boolean
  onDownload: () => void
}) {
  const { t } = useTranslation()
  const type = fileTypeOf(name)
  const ext = extensionOf(name).slice(1)
  return (
    <div className="flex flex-col items-start gap-3 p-6">
      <Icon name={FILE_TYPE_ICON[type]} size={40} className="text-on-surface-variant" />
      <p className="m-0 text-body-l">
        {kind === 'office'
          ? t('file.officeInArchive')
          : ext && !unreadable
            ? t('file.cantShow', { ext })
            : t('file.cantShowAny')}
      </p>
      <Button variant="tonal" icon="download" onClick={onDownload}>
        {t('file.download')}
      </Button>
    </div>
  )
}
