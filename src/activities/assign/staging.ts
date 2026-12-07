import { useSyncExternalStore } from 'react'

/**
 * Our own staging area for a hand-in (spec 05 §5.3): the files the student has collected, the
 * handed-in files they took out, the online text being written and the statement, per assignment (by course module id). Nothing here
 * goes anywhere until the student confirms. It lives in memory for the page, so closing and
 * reopening the panel finds it again; handing in clears it.
 */
export interface StagedFile {
  id: string
  file: File
  /** Made by a conversion from these files (Undo puts them back). */
  from: StagedFile[] | null
}

export interface Stage {
  files: StagedFile[]
  /** The online text as being written, or null while it isn't being changed. */
  text: string | null
  statement: boolean
  /** The rows a conversion is working on. */
  converting: string[]
  /** A conversion that didn't work: its rows and why. */
  failed: { ids: string[]; reason: 'unreadable' | 'converter' } | null
  /** Handed-in files (their `fileId`) the student took out: the next save leaves them out. */
  removed: string[]
}

const empty: Stage = {
  files: [],
  text: null,
  statement: false,
  converting: [],
  failed: null,
  removed: [],
}
const stages = new Map<number, Stage>()
const listeners = new Set<() => void>()
let counter = 0

function set(cmid: number, change: (stage: Stage) => Stage) {
  stages.set(cmid, change(stages.get(cmid) ?? empty))
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useStage(cmid: number): Stage {
  return useSyncExternalStore(
    subscribe,
    () => stages.get(cmid) ?? empty,
    () => empty,
  )
}

export function stageOf(cmid: number): Stage {
  return stages.get(cmid) ?? empty
}

const newId = () => `f${Date.now().toString(36)}${(counter++).toString(36)}`

export const staging = {
  add(cmid: number, files: File[]) {
    if (files.length === 0) return
    set(cmid, (stage) => ({
      ...stage,
      failed: null,
      files: [...stage.files, ...files.map((file) => ({ id: newId(), file, from: null }))],
    }))
  },
  remove(cmid: number, id: string) {
    set(cmid, (stage) => ({
      ...stage,
      failed: null,
      files: stage.files.filter((item) => item.id !== id),
    }))
  },
  /** Moves a row up (-1) or down (1). */
  move(cmid: number, id: string, delta: -1 | 1) {
    set(cmid, (stage) => {
      const at = stage.files.findIndex((item) => item.id === id)
      const to = at + delta
      if (at < 0 || to < 0 || to >= stage.files.length) return stage
      const files = [...stage.files]
      const [item] = files.splice(at, 1)
      files.splice(to, 0, item)
      return { ...stage, files }
    })
  },
  /** A conversion's result takes the place of its sources (at the first one's position). */
  replace(cmid: number, ids: string[], result: File) {
    set(cmid, (stage) => {
      const sources = stage.files.filter((item) => ids.includes(item.id))
      const at = stage.files.findIndex((item) => ids.includes(item.id))
      const rest = stage.files.filter((item) => !ids.includes(item.id))
      const made: StagedFile = { id: newId(), file: result, from: sources }
      rest.splice(Math.max(0, at), 0, made)
      return { ...stage, files: rest, converting: [], failed: null }
    })
  },
  /** Puts a converted file's sources back in its place. */
  undo(cmid: number, id: string) {
    set(cmid, (stage) => {
      const at = stage.files.findIndex((item) => item.id === id)
      const made = stage.files[at]
      if (!made?.from) return stage
      const files = [...stage.files]
      files.splice(at, 1, ...made.from)
      return { ...stage, files }
    })
  },
  converting(cmid: number, ids: string[]) {
    set(cmid, (stage) => ({ ...stage, converting: ids, failed: null }))
  },
  failed(cmid: number, ids: string[], reason: 'unreadable' | 'converter') {
    set(cmid, (stage) => ({ ...stage, converting: [], failed: { ids, reason } }))
  },
  text(cmid: number, text: string | null) {
    set(cmid, (stage) => ({ ...stage, text }))
  },
  /** Takes a handed-in file out of the next save (`keep` leaves it out), or puts it back. */
  removeSubmitted(cmid: number, fileId: string, removed: boolean) {
    set(cmid, (stage) => ({
      ...stage,
      removed: removed
        ? [...stage.removed.filter((id) => id !== fileId), fileId]
        : stage.removed.filter((id) => id !== fileId),
    }))
  },
  statement(cmid: number, accepted: boolean) {
    set(cmid, (stage) => ({ ...stage, statement: accepted }))
  },
  clear(cmid: number) {
    set(cmid, () => empty)
  },
}
