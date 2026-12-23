import { useCallback, useEffect, useRef, useState } from 'react'
import {
  etagOf,
  fetchFile,
  FileReadError,
  isCurrent,
  isUnchanged,
  keepCopy,
  readCopy,
  saveFile,
  type DeviceEntry,
} from './device'
import { STREAMED, type ViewerKind } from './kinds'
import { fileLink } from './links'
import type { FileInfo } from './meta'

/** Past this size a zip is read by ranges, not whole. */
const BIG_ZIP = 5 * 1024 * 1024

export type FileSource =
  | { state: 'loading'; progress: number | null }
  | {
      state: 'ready'
      /** The bytes, for viewers that read them all (and any file from the device). */
      blob: Blob | null
      /** A short-lived link, for viewers that stream (PDF, video, audio) when there's no copy. */
      url: string | null
      fromDevice: boolean
      /** Shown offline from an older copy: the version the device has. */
      older: DeviceEntry | null
    }
  | { state: 'error'; reason: 'offline' | 'gone' | 'failed' }

/**
 * Where a viewer reads a file from: the device's copy when it has this version (or any version,
 * offline, saying so), else Campus Virtual: through a link for the viewers that stream, or read
 * whole and kept on the device. `keep` keeps what a streaming viewer ended up with (a PDF's bytes
 * once loaded); `freshUrl` replaces an expired link (a video playing for a long time).
 */
export function useFileSource(info: FileInfo, kind: ViewerKind, attempt = 0, enabled = true) {
  const [source, setSource] = useState<FileSource>({ state: 'loading', progress: null })
  const { fileId, modifiedAt } = info
  // Read when keeping (its name and course): not a reason to read the file again.
  const latest = useRef(info)
  useEffect(() => {
    latest.current = info
  })

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const controller = new AbortController()
    const set = (next: FileSource) => {
      if (!cancelled) setSource(next)
    }
    set({ state: 'loading', progress: null })
    void (async () => {
      const copy = await readCopy(fileId).catch(() => null)
      const current = copy && isCurrent(copy.entry, modifiedAt)
      const offline = navigator.onLine === false
      const showCopy = ({ blob, entry }: NonNullable<typeof copy>) =>
        set({
          state: 'ready',
          blob,
          url: null,
          fromDevice: true,
          older: current || !modifiedAt ? null : entry,
        })
      if (copy && (current || offline)) return showCopy(copy)
      // No date says whether this one was replaced: Campus Virtual is asked.
      const undated = modifiedAt ? null : copy
      try {
        // A big zip lists from its directory by ranges instead of being read whole.
        const streamed =
          STREAMED.has(kind) || (kind === 'archive' && (latest.current.size ?? 0) > BIG_ZIP)
        if (streamed) {
          const { url } = await fileLink(fileId)
          if (undated && (await isUnchanged(undated.entry, url, controller.signal)))
            return showCopy(undated)
          set({ state: 'ready', blob: null, url, fromDevice: false, older: null })
          // A saved file that changed on Campus Virtual: its copy is brought up to date meanwhile.
          if (copy?.entry.saved) void saveFile(latest.current).catch(() => undefined)
          return
        }
        const read = await fetchFile(fileId, {
          unless: undated?.entry.etag ?? null,
          signal: controller.signal,
          onProgress: (loaded, total) =>
            set({ state: 'loading', progress: total ? loaded / total : null }),
        })
        if (!read) return undated ? showCopy(undated) : undefined
        const { blob, etag } = read
        await keepCopy(latest.current, blob, { save: copy?.entry.saved === true, etag })
        set({ state: 'ready', blob, url: null, fromDevice: false, older: null })
      } catch (error) {
        if (controller.signal.aborted) return
        const reason =
          error instanceof FileReadError ? error.reason : offline ? 'offline' : 'failed'
        // Nobody can say now: the copy is better than nothing.
        if (undated && reason !== 'gone') return showCopy(undated)
        set({ state: 'error', reason })
      }
    })()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [fileId, modifiedAt, kind, attempt, enabled])

  const keep = useCallback((blob: Blob) => {
    const info = latest.current
    void (async () => {
      const etag = info.modifiedAt ? null : await etagOf((await fileLink(info.fileId)).url)
      await keepCopy(info, blob, { etag })
    })().catch(() => undefined)
  }, [])
  const freshUrl = useCallback(async () => (await fileLink(fileId, { fresh: true })).url, [fileId])
  return { source, keep, freshUrl }
}
