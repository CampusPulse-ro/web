import { useSyncExternalStore } from 'react'
import type { CvFileRef } from '../api/useCampusVirtualActivities'

/** A Campus Virtual file the app can show: its ref (id, name, type, size, date) and where it is. */
export interface FileInfo extends CvFileRef {
  courseId?: number | null
  /** The activity it belongs to (a resource, a folder), for Open on Campus Virtual. */
  cmid?: number | null
  /** Its activity's page on Campus Virtual. */
  cvUrl?: string | null
}

/**
 * What this tab knows about files it has shown (a file panel's address holds only its id): kept
 * per tab, the newest 300.
 */
const storageKey = 'campuspulse.fileInfo'

function read(): Record<string, FileInfo> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}')
    return value && typeof value === 'object' ? (value as Record<string, FileInfo>) : {}
  } catch {
    return {}
  }
}

const listeners = new Set<() => void>()
let changes = 0

/** Remembers files about to be shown (a row's, an activity's, a search result's). */
export function rememberFiles(files: FileInfo[]) {
  if (files.length === 0) return
  const all = read()
  const before = JSON.stringify(all)
  for (const file of files) all[file.fileId] = { ...all[file.fileId], ...file }
  if (JSON.stringify(all) === before) return
  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify(Object.fromEntries(Object.entries(all).slice(-300))),
    )
  } catch {
    // storage full or blocked: the panel names the file once it has loaded it
  }
  changes++
  for (const listener of listeners) listener()
}

/** Draws a component again when files get their names (`fileInfoOf`). */
export function useRememberedFiles() {
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => changes,
  )
}

export function fileInfoOf(fileId: string): FileInfo | null {
  return read()[fileId] ?? null
}
