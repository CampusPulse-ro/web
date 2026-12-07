import { useSyncExternalStore } from 'react'
import { fileLink } from './links'
import type { FileInfo } from './meta'

/**
 * Copies of Campus Virtual files on this device (`courses-ux/04` §4.6), in Cache Storage, for this
 * account only: the API serves files `no-store`, so the browser's own cache never holds them.
 *
 * - **Kept**: files the student opened, kept automatically (unless they turned it off), removed
 *   when not opened for 30 days or when they take more than 1 GB or a tenth of the browser's quota,
 *   the least recently opened first.
 * - **Saved**: files the student saved for offline, kept until they remove them.
 *
 * Sign-out removes them all (`forgetDeviceFiles`), as it does the saved copy of the data.
 */

const CACHE = 'campuspulse-files'
const INDEX_KEY = 'campuspulse.files.index'
const KEEP_KEY = 'campuspulse.files.keepOpened'
const DAY = 86_400_000
const KEPT_DAYS = 30
const KEPT_MAX = 1024 ** 3

/** What the device holds of a file. */
export interface DeviceEntry {
  fileId: string
  name: string
  mimeType: string | null
  /** Bytes on the device. */
  size: number
  /** Campus Virtual's date for the version kept (a newer one there makes this copy old). */
  modifiedAt: string | null
  courseId: number | null
  /** Saved for offline (else kept automatically). */
  saved: boolean
  keptAt: number
  openedAt: number
}

interface Index {
  owner: string | null
  entries: Record<string, DeviceEntry>
}

let index: Index = readIndex()
const listeners = new Set<() => void>()

function readIndex(): Index {
  try {
    const value = JSON.parse(localStorage.getItem(INDEX_KEY) ?? 'null') as Index | null
    return value && typeof value === 'object' && value.entries
      ? value
      : { owner: null, entries: {} }
  } catch {
    return { owner: null, entries: {} }
  }
}

function writeIndex(next: Index) {
  index = next
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(next))
  } catch {
    // storage full or blocked: the copies stay, their index is rebuilt as files open
  }
  for (const listener of listeners) listener()
}

// Another tab saved, removed or signed out.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key !== INDEX_KEY) return
    index = readIndex()
    for (const listener of listeners) listener()
  })

const keyOf = (fileId: string) =>
  new Request(`${window.location.origin}/__campuspulse-files/${fileId}`)

const hasCaches = () => typeof caches !== 'undefined'

async function open(): Promise<Cache | null> {
  if (!hasCaches()) return null
  try {
    return await caches.open(CACHE)
  } catch {
    return null
  }
}

/**
 * The account whose copies these are: another account's are removed first (a shared lab PC where
 * someone signed in without the previous person signing out cleanly).
 */
export async function deviceFilesFor(userId: string) {
  if (index.owner === userId) return
  if (index.owner !== null || Object.keys(index.entries).length) await forgetDeviceFiles()
  writeIndex({ owner: userId, entries: {} })
  void evict()
}

/** Removes every copy (sign-out). */
export async function forgetDeviceFiles() {
  writeIndex({ owner: null, entries: {} })
  if (hasCaches()) await caches.delete(CACHE).catch(() => undefined)
}

/** Whether files the student opens are kept automatically (Profile → Storage; on by default). */
export function keepsOpenedFiles(): boolean {
  return localStorage.getItem(KEEP_KEY) !== '0'
}

export function setKeepsOpenedFiles(keep: boolean) {
  try {
    localStorage.setItem(KEEP_KEY, keep ? '1' : '0')
  } catch {
    // blocked: the default stays
  }
  for (const listener of listeners) listener()
  if (!keep) void removeKept()
}

/** The device's copy of a file, if it has one (marked as opened now). */
export async function readCopy(fileId: string): Promise<{ blob: Blob; entry: DeviceEntry } | null> {
  const entry = index.entries[fileId]
  if (!entry) return null
  const cache = await open()
  const response = await cache?.match(keyOf(fileId))
  if (!response) {
    // Gone from the browser's storage (cleared): forget it.
    const { [fileId]: _gone, ...rest } = index.entries
    writeIndex({ ...index, entries: rest })
    return null
  }
  const blob = await response.blob()
  writeIndex({
    ...index,
    entries: { ...index.entries, [fileId]: { ...entry, openedAt: Date.now() } },
  })
  return { blob, entry }
}

/**
 * Keeps a copy of a file just read (automatically, if the student keeps opened files; `save`: as
 * saved for offline, always).
 */
export async function keepCopy(info: FileInfo, blob: Blob, { save = false } = {}) {
  const before = index.entries[info.fileId]
  if (!save && !before?.saved && !keepsOpenedFiles()) return
  const cache = await open()
  if (!cache || index.owner === null) return
  try {
    await cache.put(
      keyOf(info.fileId),
      new Response(blob, { headers: { 'Content-Type': blob.type || info.mimeType || '' } }),
    )
  } catch {
    // quota: nothing kept
    return
  }
  const now = Date.now()
  writeIndex({
    ...index,
    entries: {
      ...index.entries,
      [info.fileId]: {
        fileId: info.fileId,
        name: info.name,
        mimeType: info.mimeType,
        size: blob.size,
        modifiedAt: info.modifiedAt,
        courseId: info.courseId ?? before?.courseId ?? null,
        saved: save || before?.saved === true,
        keptAt: now,
        openedAt: now,
      },
    },
  })
  if (!save) void evict()
}

/** Why a file couldn't be read: offline, gone from Campus Virtual, or anything else. */
export class FileReadError extends Error {
  readonly reason: 'offline' | 'gone' | 'failed'
  constructor(reason: 'offline' | 'gone' | 'failed') {
    super(`File not read: ${reason}`)
    this.reason = reason
  }
}

/**
 * Reads a whole file from Campus Virtual through a short-lived link (a fresh one if the first had
 * expired), reporting how far it has got.
 */
export async function fetchFile(
  fileId: string,
  {
    onProgress,
    signal,
  }: { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<Blob> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    throw new FileReadError('offline')
  let response: Response
  try {
    let { url } = await fileLink(fileId)
    response = await fetch(url, { signal })
    if (response.status === 403) {
      url = (await fileLink(fileId, { fresh: true })).url
      response = await fetch(url, { signal })
    }
  } catch (error) {
    if (signal?.aborted) throw error
    throw new FileReadError(navigator.onLine === false ? 'offline' : 'failed')
  }
  if (response.status === 404) throw new FileReadError('gone')
  if (!response.ok || !response.body) throw new FileReadError('failed')
  const total = Number(response.headers.get('Content-Length')) || 0
  const type = response.headers.get('Content-Type') ?? ''
  const reader = response.body.getReader()
  const parts: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    loaded += value.length
    onProgress?.(loaded, total || loaded)
  }
  return new Blob(parts as BlobPart[], { type })
}

/** Saves a file for offline: from the device's own copy if it has the same version, else read. */
export async function saveFile(info: FileInfo, options: Parameters<typeof fetchFile>[1] = {}) {
  const entry = index.entries[info.fileId]
  if (entry && entry.modifiedAt === info.modifiedAt) {
    writeIndex({
      ...index,
      entries: {
        ...index.entries,
        [info.fileId]: { ...entry, saved: true, courseId: info.courseId ?? entry.courseId },
      },
    })
    return
  }
  const blob = await fetchFile(info.fileId, options)
  await keepCopy(info, blob, { save: true })
}

/** No longer saved for offline: it stays as a kept copy until it ages out. */
export function unsaveFile(fileId: string) {
  const entry = index.entries[fileId]
  if (!entry) return
  writeIndex({
    ...index,
    entries: { ...index.entries, [fileId]: { ...entry, saved: false, openedAt: Date.now() } },
  })
}

async function remove(ids: string[]) {
  if (ids.length === 0) return
  const cache = await open()
  await Promise.all(ids.map((id) => cache?.delete(keyOf(id))))
  const entries = { ...index.entries }
  for (const id of ids) delete entries[id]
  writeIndex({ ...index, entries })
}

/** Removes the copies of one course's files (saved and kept). */
export function removeCourseFiles(courseId: number) {
  return remove(
    Object.values(index.entries)
      .filter((e) => e.courseId === courseId)
      .map((e) => e.fileId),
  )
}

/** Removes the copies kept automatically. */
export function removeKept() {
  return remove(
    Object.values(index.entries)
      .filter((e) => !e.saved)
      .map((e) => e.fileId),
  )
}

/** Removes every copy, saved ones too, but stays this account's. */
export async function removeAllFiles() {
  await remove(Object.keys(index.entries))
}

/** Drops kept copies not opened for 30 days, then the least recently opened past the limit. */
async function evict() {
  const now = Date.now()
  const kept = Object.values(index.entries).filter((e) => !e.saved)
  const old = kept.filter((e) => now - e.openedAt > KEPT_DAYS * DAY).map((e) => e.fileId)
  let quota = KEPT_MAX
  try {
    const estimate = await navigator.storage?.estimate?.()
    if (estimate?.quota) quota = Math.min(KEPT_MAX, estimate.quota / 10)
  } catch {
    // no estimate: 1 GB
  }
  const fresh = kept.filter((e) => !old.includes(e.fileId)).sort((a, b) => b.openedAt - a.openedAt)
  let total = 0
  const over: string[] = []
  for (const entry of fresh) {
    total += entry.size
    if (total > quota) over.push(entry.fileId)
  }
  await remove([...old, ...over])
}

/** Whether the device holds a PDF (its viewer is then loaded ahead, for opening it offline). */
export function hasPdfCopies(): boolean {
  return Object.values(index.entries).some(
    (entry) => entry.mimeType === 'application/pdf' || entry.name.toLowerCase().endsWith('.pdf'),
  )
}

/** Asks the browser to keep this site's storage when it needs space (the first save asks). */
export async function persistStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}

export async function storagePersisted(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false
  } catch {
    return false
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Every copy on this device, updated as they change (any tab). */
export function useDeviceFiles(): Record<string, DeviceEntry> {
  return useSyncExternalStore(subscribe, () => index.entries)
}

/** One file's copy, or null. */
export function useDeviceFile(fileId: string): DeviceEntry | null {
  return useSyncExternalStore(subscribe, () => index.entries[fileId] ?? null)
}

/** Whether opened files are kept, updated when it changes. */
export function useKeepsOpenedFiles(): boolean {
  return useSyncExternalStore(subscribe, keepsOpenedFiles)
}
