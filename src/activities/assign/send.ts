import { useSyncExternalStore } from 'react'
import { api, ApiError, sendForm, unwrap } from '../../api/client'
import { queryClient } from '../../api/queryClient'
import type { components } from '../../api/schema'
import { cvAssignmentKey, type CvAssignmentDetail } from '../../api/useCampusVirtualActivities'

type InputProblem = components['schemas']['CampusVirtualInputProblem']
type NotEditable = components['schemas']['CampusVirtualNotEditable']

/** A file as it went out, and as the receipt lists it. */
export interface SentFile {
  name: string
  bytes: number
  /** Hex SHA-256 of what was sent (proof of what it was). */
  sha256: string | null
}

/** What Campus Virtual has after a write, from its re-read (spec 05 §5.8). */
export interface Receipt {
  kind: 'handedIn' | 'draft' | 'submitted'
  at: number
  /** What Campus Virtual lists now. */
  files: { name: string; bytes: number }[]
  /** What was sent, with hashes; empty for submit-for-grading (nothing is sent). */
  sent: SentFile[]
  /** The re-read lists exactly what was sent. */
  matches: boolean
  words: number | null
}

export type Failure =
  /** Campus Virtual answered but didn't make the change: its words. */
  | { kind: 'refused'; reasons: string[] }
  /** A fresh read says it can't be changed now. */
  | { kind: 'notAllowed'; reason: NotEditable | null }
  /** The API found what was sent breaks the rules. */
  | { kind: 'invalid'; problems: InputProblem[] }
  | { kind: 'stopped' }
  /** The upload didn't get through: nothing changed. */
  | { kind: 'upload' }
  /** The connection went after the files were sent, and the re-read shows it didn't arrive. */
  | { kind: 'notHandedIn' }
  /** The submission isn't the version the student confirmed on any more: nothing was sent. */
  | { kind: 'changed' }
  | { kind: 'reconnect' }
  | { kind: 'notConnected' }
  | { kind: 'unavailable' }
  | { kind: 'failed' }

export type Sending =
  | { phase: 'idle' }
  | { phase: 'uploading'; loaded: number; total: number; count: number }
  | { phase: 'handing'; count: number }
  /** The connection went: re-reading to see whether Campus Virtual got it. */
  | { phase: 'checking' }
  | { phase: 'done'; receipt: Receipt }
  | { phase: 'failed'; failure: Failure }

const idle: Sending = { phase: 'idle' }
const states = new Map<number, Sending>()
const controllers = new Map<number, AbortController>()
const listeners = new Set<() => void>()

function set(cmid: number, state: Sending) {
  states.set(cmid, state)
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A hand-in's progress, for the panel and its shelf chip. It runs on if the panel closes. */
export function useSending(cmid: number): Sending {
  return useSyncExternalStore(
    subscribe,
    () => states.get(cmid) ?? idle,
    () => idle,
  )
}

/** Whether something is on its way to Campus Virtual for this activity (closing asks first). */
export function isSending(cmid: number): boolean {
  const phase = states.get(cmid)?.phase
  return phase === 'uploading' || phase === 'handing' || phase === 'checking'
}

/** Whether any hand-in is on its way. */
export const anySending = () => [...states.keys()].some(isSending)

/** Stops an upload (only while uploading: once handed over, Campus Virtual decides). */
export function stopSending(cmid: number) {
  if (states.get(cmid)?.phase === 'uploading') controllers.get(cmid)?.abort()
}

export function dismissSending(cmid: number) {
  set(cmid, idle)
}

async function sha256(file: File): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    return null
  }
}

const receiptKey = (cmid: number) => `campuspulse.receipt.${cmid}`

/** The hashes of the last hand-in from this device, for Copy receipt after a reload. */
export function savedHashes(cmid: number, modifiedAt: string | null): SentFile[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(receiptKey(cmid)) ?? 'null') as {
      modifiedAt: string | null
      sent: SentFile[]
    } | null
    return saved && saved.modifiedAt === modifiedAt ? saved.sent : null
  } catch {
    return null
  }
}

function failureOf(error: unknown): Failure {
  if (error instanceof DOMException && error.name === 'AbortError') return { kind: 'stopped' }
  if (error instanceof ApiError) {
    const body = (error.body ?? {}) as {
      reasons?: string[]
      reason?: NotEditable
      inputProblems?: InputProblem[]
    }
    switch (error.type) {
      case 'campus-virtual-write-refused':
        return { kind: 'refused', reasons: body.reasons ?? [] }
      case 'campus-virtual-not-allowed':
        return { kind: 'notAllowed', reason: body.reason ?? null }
      case 'campus-virtual-invalid-input':
        return { kind: 'invalid', problems: body.inputProblems ?? [] }
      case 'campus-virtual-submission-changed':
        return { kind: 'changed' }
      case 'campus-virtual-reconnect':
        return { kind: 'reconnect' }
      case 'campus-virtual-not-connected':
        return { kind: 'notConnected' }
      case 'campus-virtual-unavailable':
        return { kind: 'unavailable' }
    }
  }
  return { kind: 'failed' }
}

function receiptOf(
  kind: Receipt['kind'],
  detail: CvAssignmentDetail,
  sent: SentFile[],
  /** The files Campus Virtual should list now (kept, then new), or null if they weren't sent. */
  expected: { name: string; bytes: number }[] | null,
): Receipt {
  const files = detail.submission.files.map(({ name, bytes }) => ({ name, bytes }))
  const matches =
    !expected ||
    (files.length === expected.length &&
      expected.every((file) =>
        files.some((had) => had.name === file.name && had.bytes === file.bytes),
      ))
  const text = detail.submission.text.trim()
  return {
    kind,
    at: detail.submission.modifiedAt ? Date.parse(detail.submission.modifiedAt) : Date.now(),
    files,
    sent,
    matches,
    words: text ? text.split(/\s+/).length : null,
  }
}

/** After a write: the re-read in the cache, and the lists that change with it re-read too. */
function settle(courseId: number, assignmentId: number, detail: CvAssignmentDetail) {
  queryClient.setQueryData(cvAssignmentKey(courseId, assignmentId), detail)
  void queryClient.invalidateQueries({ queryKey: ['campusVirtual', 'deadlines'] })
  void queryClient.invalidateQueries({ queryKey: ['campusVirtual', 'assignments'] })
}

/** After a failure: when the submission isn't what the page shows, what's there now replaces it. */
function fail(courseId: number, assignmentId: number, cmid: number, error: unknown) {
  const failure = failureOf(error)
  if (failure.kind === 'changed')
    void queryClient.invalidateQueries({ queryKey: cvAssignmentKey(courseId, assignmentId) })
  set(cmid, { phase: 'failed', failure })
}

async function reread(courseId: number, assignmentId: number): Promise<CvAssignmentDetail> {
  return unwrap(
    await api.GET('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}', {
      params: { path: { courseId, assignmentId } },
    }),
  )
}

/**
 * Hands in (or saves a draft): `PUT …/submission` with the handed-in files to keep (by `fileId`)
 * and the new ones (a save sets exactly those) and/or the text, uploading with a real percentage.
 * The API checks it against the rules, saves, and answers Campus Virtual's re-read, which becomes
 * the receipt. If the connection goes after every byte was sent, a fresh read decides whether it
 * arrived.
 */
export async function handIn({
  cmid,
  courseId,
  assignmentId,
  files,
  text,
  acceptStatement,
  draft,
  modifiedAt,
  onDone,
}: {
  cmid: number
  courseId: number
  assignmentId: number
  /** The file set changes: the handed-in files kept, and the new ones. Null leaves the files. */
  files: { keep: { fileId: string; name: string; bytes: number }[]; add: File[] } | null
  text: string | null
  acceptStatement: boolean
  draft: boolean
  /** The submission's own, as shown when the student confirmed: if it changed since, nothing is sent. */
  modifiedAt: string | null
  onDone?: (receipt: Receipt) => void
}) {
  const controller = new AbortController()
  controllers.set(cmid, controller)
  const added = files?.add ?? []
  const count = added.length
  set(cmid, { phase: 'uploading', loaded: 0, total: 0, count })
  const expected = files
    ? [
        ...files.keep.map(({ name, bytes }) => ({ name, bytes })),
        ...added.map((file) => ({ name: file.name, bytes: file.size })),
      ]
    : null
  const sent: SentFile[] = files
    ? await Promise.all(
        added.map(async (file) => ({
          name: file.name,
          bytes: file.size,
          sha256: await sha256(file),
        })),
      )
    : []

  const form = new FormData()
  if (text !== null) form.append('text', text)
  if (acceptStatement) form.append('acceptStatement', 'true')
  form.append('modifiedAt', modifiedAt ?? '')
  if (files) {
    form.append('keep', JSON.stringify(files.keep.map((file) => file.fileId)))
    form.append(
      'files',
      JSON.stringify(added.map((file) => ({ name: file.name, bytes: file.size }))),
    )
    for (const file of added) form.append('file', file, file.name)
  }

  let uploaded = false
  const path = `/me/campus-virtual/courses/${courseId}/assignments/${assignmentId}/submission`
  const finish = (detail: CvAssignmentDetail) => {
    settle(courseId, assignmentId, detail)
    const receipt = receiptOf(draft ? 'draft' : 'handedIn', detail, sent, expected)
    try {
      localStorage.setItem(
        receiptKey(cmid),
        JSON.stringify({ modifiedAt: detail.submission.modifiedAt, sent }),
      )
    } catch {
      // storage blocked: Copy receipt has no hashes after a reload
    }
    set(cmid, { phase: 'done', receipt })
    onDone?.(receipt)
  }
  try {
    const detail = await sendForm<CvAssignmentDetail>('PUT', path, form, {
      signal: controller.signal,
      onProgress: ({ loaded, total }) => set(cmid, { phase: 'uploading', loaded, total, count }),
      onSent: () => {
        uploaded = true
        set(cmid, { phase: 'handing', count })
      },
    })
    finish(detail)
  } catch (error) {
    const lost = error instanceof TypeError || (error instanceof ApiError && error.status >= 502)
    if (uploaded && lost) {
      // The files went out and then the answer didn't come: what does Campus Virtual have?
      set(cmid, { phase: 'checking' })
      try {
        const detail = await reread(courseId, assignmentId)
        const receipt = receiptOf(draft ? 'draft' : 'handedIn', detail, sent, expected)
        if (receipt.matches && expected !== null) finish(detail)
        else set(cmid, { phase: 'failed', failure: { kind: 'notHandedIn' } })
      } catch {
        set(cmid, { phase: 'failed', failure: { kind: 'notHandedIn' } })
      }
    } else if (!uploaded && error instanceof TypeError) {
      set(cmid, { phase: 'failed', failure: { kind: 'upload' } })
    } else fail(courseId, assignmentId, cmid, error)
  } finally {
    controllers.delete(cmid)
  }
}

/** `POST …/submit-for-grading` (drafts on): after it the student can't change it. */
export async function submitForGrading({
  cmid,
  courseId,
  assignmentId,
  acceptStatement,
  modifiedAt,
}: {
  cmid: number
  courseId: number
  assignmentId: number
  acceptStatement: boolean
  /** As in `handIn`. */
  modifiedAt: string | null
}) {
  set(cmid, { phase: 'handing', count: 0 })
  try {
    const detail = unwrap(
      await api.POST(
        '/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/submission/submit-for-grading',
        { params: { path: { courseId, assignmentId } }, body: { acceptStatement, modifiedAt } },
      ),
    )
    settle(courseId, assignmentId, detail)
    set(cmid, { phase: 'done', receipt: receiptOf('submitted', detail, [], null) })
  } catch (error) {
    fail(courseId, assignmentId, cmid, error)
  }
}
