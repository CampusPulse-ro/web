import { useSyncExternalStore } from 'react'
import { forgetStagedStore, stagedFor, storedStages, storeStage } from './stagedStore'

/**
 * Our own staging area for a hand-in (spec 05 §5.3): the files the student has collected, the
 * handed-in files they took out, the online text being written and the statement, per assignment
 * (by course module id). Nothing here goes anywhere until the student confirms. Closing and
 * reopening the panel finds it again, and so does a reload: the files, the text and the removals
 * are kept on this device for the account (`stagedStore.ts`; the statement is asked again).
 * Handing in clears it; sign-out removes it all.
 */
export interface StagedFile {
  id: string
  file: File
  /** Made by a conversion from these files (Undo puts them back). */
  from: StagedFile[] | null
}

/**
 * Why a conversion didn't work: a file the browser can't read, the converter off or busy, or the
 * converter's own answer (couldn't, password-protected, too big, too many conversions at once).
 */
export type ConvertFailure =
  | 'unreadable'
  /** The PDF would lose characters its font can't draw (`symbols`). */
  | 'symbols'
  | 'converter'
  | 'serverFailed'
  | 'passwordProtected'
  | 'tooBig'
  | 'limit'

export interface Stage {
  files: StagedFile[]
  /** The online text as being written, or null while it isn't being changed. */
  text: string | null
  /** The text Campus Virtual had when that one was started: if it has another one now, someone
   * changed it since (the student, on another device). */
  textBase: string | null
  /** The student's own text, while they go on with the one on Campus Virtual instead. */
  textAside: string | null
  statement: boolean
  /** The rows a conversion is working on. */
  converting: string[]
  /** A conversion that didn't work: its rows and why. */
  failed: { ids: string[]; reason: ConvertFailure; symbols?: string[] } | null
  /** Handed-in files (their `fileId`) the student took out: the next save leaves them out. */
  removed: string[]
  /** Brought back from this device after a reload, and not changed since. */
  restored: boolean
}

const empty: Stage = {
  files: [],
  text: null,
  textBase: null,
  textAside: null,
  statement: false,
  converting: [],
  failed: null,
  removed: [],
  restored: false,
}
const stages = new Map<number, Stage>()
const listeners = new Set<() => void>()
const pending = new Map<number, number>()
let counter = 0

const notify = () => {
  for (const listener of listeners) listener()
}

function set(cmid: number, change: (stage: Stage) => Stage) {
  const next = change(stages.get(cmid) ?? empty)
  stages.set(cmid, next.restored ? { ...next, restored: false } : next)
  notify()
  // Kept on the device a moment later (typing changes the text at every key).
  window.clearTimeout(pending.get(cmid))
  pending.set(
    cmid,
    window.setTimeout(() => {
      pending.delete(cmid)
      const stage = stages.get(cmid) ?? empty
      void storeStage({
        cmid,
        files: stage.files,
        text: stage.text,
        textBase: stage.textBase,
        textAside: stage.textAside,
        removed: stage.removed,
      })
    }, 400),
  )
}

/** After sign-in (or a reload): brings back what this account had staged on this device. */
export async function restoreStaging(userId: string) {
  const stored = await stagedFor(userId)
  let changed = false
  for (const saved of stored) {
    // Something staged since the page loaded wins over the stored copy.
    if (stages.has(saved.cmid)) continue
    stages.set(saved.cmid, {
      ...empty,
      files: saved.files,
      text: saved.text,
      textBase: saved.textBase ?? null,
      textAside: saved.textAside ?? null,
      removed: saved.removed,
      restored: true,
    })
    changed = true
  }
  if (changed) notify()
}

/** Sign-out: every staging area, in the page and on the device. */
export function forgetStaging(): Promise<void> {
  for (const timer of pending.values()) window.clearTimeout(timer)
  pending.clear()
  stages.clear()
  notify()
  return forgetStagedStore()
}

/** Work the student would lose with this staging area: files, a text that isn't Campus Virtual's. */
const holdsWork = (stage: Pick<Stage, 'files' | 'text' | 'removed'> & Partial<Stage>) =>
  stage.files.length > 0 ||
  stage.removed.length > 0 ||
  !!stage.textAside?.trim() ||
  (stage.text !== null && stage.text !== (stage.textBase ?? ''))

/** The assignments (by course module id) with work that isn't handed in, other tabs' too. */
export async function notHandedIn(): Promise<number[]> {
  const found = new Map<number, boolean>()
  for (const stage of await storedStages()) found.set(stage.cmid, holdsWork(stage))
  // What this page has is newer than what it stored.
  for (const [cmid, stage] of stages) found.set(cmid, holdsWork(stage))
  return [...found].filter(([, holds]) => holds).map(([cmid]) => cmid)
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
  failed(cmid: number, ids: string[], reason: ConvertFailure, symbols?: string[]) {
    set(cmid, (stage) => ({ ...stage, converting: [], failed: { ids, reason, symbols } }))
  },
  /** `current`: the text on Campus Virtual now, which the first change starts from. */
  text(cmid: number, text: string, current: string) {
    set(cmid, (stage) => ({
      ...stage,
      text,
      textBase: stage.text === null ? current : stage.textBase,
    }))
  },
  /** The student saw that Campus Virtual has another text now: theirs is to replace that one... */
  keepText(cmid: number, current: string) {
    set(cmid, (stage) => ({ ...stage, textBase: current }))
  },
  /** ...or they go on with that one, and can have theirs back. */
  setTextAside(cmid: number) {
    set(cmid, (stage) => ({ ...stage, text: null, textBase: null, textAside: stage.text }))
  },
  /** Theirs again, over the one on Campus Virtual now; what they changed since is put aside. */
  takeTextBack(cmid: number, current: string) {
    set(cmid, (stage) => ({
      ...stage,
      text: stage.textAside,
      textBase: current,
      textAside: stage.text,
    }))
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
  /** Campus Virtual has these now (`current`: the text it has): they go, and what was added or
   * written since they went stays. */
  sent(cmid: number, went: Pick<Stage, 'files' | 'text' | 'removed'>, current: string) {
    set(cmid, (stage) => ({
      ...empty,
      files: stage.files.filter(({ id }) => !went.files.some((file) => file.id === id)),
      ...(stage.text !== went.text && { text: stage.text, textBase: current }),
      removed: stage.removed.filter((id) => !went.removed.includes(id)),
      textAside: went.text === null ? stage.textAside : null,
    }))
  },
}
