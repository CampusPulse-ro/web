import { useCallback, useEffect, useRef, useState } from 'react'
import { etagOf, isCurrent, isUnchanged, keepCopy, readCopy } from './device'
import { saveBlob } from './links'
import type { FileInfo } from './meta'
import {
  conversionEndOf,
  endOfStatus,
  pause,
  previewLink,
  readPreview,
  requestPreview,
  type ConversionEnd,
} from './preview'

export type PreviewState =
  | { phase: 'starting' }
  | { phase: 'waiting'; state: 'queued' | 'converting'; position: number | null; since: number }
  | { phase: 'ready'; blob: Blob | null; url: string | null; fromDevice: boolean }
  | { phase: 'ended'; end: ConversionEnd }
  | { phase: 'error'; offline: boolean }

/** A converted PDF on show: the viewer's header offers it (Download the PDF) and says so. */
export interface ConvertedPdf {
  download: () => Promise<void>
}

/**
 * Tells the viewer's header (`onConverted`) while a converted PDF is shown, and stops when it
 * isn't any more: Download the PDF gets the bytes shown (or reads them through the link).
 */
export function useReportConverted(
  info: FileInfo,
  state: PreviewState,
  showing: boolean,
  onConverted?: (pdf: ConvertedPdf | null) => void,
) {
  const blob = state.phase === 'ready' && showing ? state.blob : null
  const url = state.phase === 'ready' && showing ? state.url : null
  const name = previewInfo(info).name
  useEffect(() => {
    if (!onConverted || (!blob && !url)) return
    onConverted({
      download: async () => {
        const bytes = blob ?? (await (await fetch(url!)).blob())
        saveBlob(bytes, name)
      },
    })
    return () => onConverted(null)
  }, [blob, url, name, onConverted])
}

/** The device keeps a converted preview beside the original, under its own key. */
export const previewKey = (fileId: string) => `${fileId}.pdf`

/** What the device's copy of a preview is filed as (Profile → Storage lists it by this name). */
export function previewInfo(info: FileInfo): FileInfo {
  const at = info.name.lastIndexOf('.')
  return {
    ...info,
    fileId: previewKey(info.fileId),
    name: `${at > 0 ? info.name.slice(0, at) : info.name}.pdf`,
    mimeType: 'application/pdf',
  }
}

/**
 * A course office file's PDF from CampusPulse's converter (`courses-ux/04` §4.3): the device's copy
 * of this version when it has one (any version offline), else asked for and waited on (the API's
 * `Retry-After`, about 2 s; a 404 asks again), then a link pdf.js streams, or the bytes the last read
 * brought. What was read is kept on the device. `enabled` false: nothing is asked.
 */
export function usePreview(info: FileInfo, enabled = true, attempt = 0) {
  const [state, setState] = useState<PreviewState>({ phase: 'starting' })
  const { fileId, modifiedAt } = info
  const latest = useRef(info)
  const streamed = useRef<string | null>(null)
  useEffect(() => {
    latest.current = info
  })

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const { signal } = controller
    const set = (next: PreviewState) => {
      if (!signal.aborted) setState(next)
    }
    set({ phase: 'starting' })
    void (async () => {
      const copy = await readCopy(previewKey(fileId)).catch(() => null)
      const offline = navigator.onLine === false
      const showCopy = (blob: Blob) => set({ phase: 'ready', blob, url: null, fromDevice: true })
      if (copy && (isCurrent(copy.entry, modifiedAt) || offline)) return showCopy(copy.blob)
      if (offline) {
        set({ phase: 'error', offline: true })
        return
      }
      try {
        let since = Date.now()
        let status = await requestPreview(fileId)
        let retryMs = 2000
        for (;;) {
          if (signal.aborted) return
          const end = endOfStatus(status)
          if (end) {
            set({ phase: 'ended', end })
            return
          }
          if (status.state === 'ready') {
            const url = await previewLink(fileId)
            // No date says whether the file was replaced: only a new preview is loaded again.
            if (copy && !modifiedAt && (await isUnchanged(copy.entry, url, signal)))
              return showCopy(copy.blob)
            streamed.current = url
            set({ phase: 'ready', blob: null, url, fromDevice: false })
            return
          }
          set({
            phase: 'waiting',
            state: status.state === 'queued' ? 'queued' : 'converting',
            position: status.position,
            since,
          })
          await pause(retryMs, signal)
          if (signal.aborted) return
          const read = await readPreview(fileId, signal)
          if (read.kind === 'pdf') {
            void keepCopy(previewInfo(latest.current), read.blob, { etag: read.etag })
            set({ phase: 'ready', blob: read.blob, url: null, fromDevice: false })
            return
          }
          if (read.kind === 'missing') {
            // Not asked for any more (the server restarted, or it expired): ask again.
            since = Date.now()
            status = await requestPreview(fileId)
            retryMs = 2000
            continue
          }
          status = read.status
          retryMs = read.retryMs
        }
      } catch (error) {
        if (signal.aborted) return
        const end = conversionEndOf(error)
        // Nobody can say now whether it was replaced: the copy is better than nothing.
        if (copy && !modifiedAt && end?.state !== 'failed' && end?.state !== 'unsupported')
          return showCopy(copy.blob)
        set(end ? { phase: 'ended', end } : { phase: 'error', offline: navigator.onLine === false })
      }
    })()
    return () => controller.abort()
  }, [fileId, modifiedAt, enabled, attempt])

  /** The bytes pdf.js read through the link: kept on the device like the original. */
  const keep = useCallback((blob: Blob) => {
    const pdf = previewInfo(latest.current)
    const url = streamed.current
    void (async () => {
      const etag = pdf.modifiedAt || !url ? null : await etagOf(url)
      await keepCopy(pdf, blob, { etag })
    })()
  }, [])
  return { state, keep }
}
