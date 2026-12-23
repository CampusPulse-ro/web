import { useSyncExternalStore } from 'react'
import { api, ApiError, sendForm, unwrap } from '../../api/client'
import { fateOf } from '../../api/once'
import { queryClient } from '../../api/queryClient'
import type { components } from '../../api/schema'
import { cvAssignmentKey, type CvAssignmentDetail } from '../../api/useCampusVirtualActivities'
import { holds, lookFor, whatBecameOf, type Sent } from './arrived'
import { cleanName, countWords } from './checks'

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
  /** Campus Virtual answered but didn't make the change: its words. `changed`: some of it, maybe. */
  | { kind: 'refused'; reasons: string[]; changed: boolean }
  /** A fresh read says it can't be changed now. */
  | { kind: 'notAllowed'; reason: NotEditable | null }
  /** The API found what was sent breaks the rules. */
  | { kind: 'invalid'; problems: InputProblem[] }
  | { kind: 'stopped' }
  /** It was handed in, but Campus Virtual couldn't be read again: the page shows what was before. */
  | { kind: 'written' }
  /** The upload didn't get through: nothing changed. */
  | { kind: 'upload' }
  /** No answer came, and Campus Virtual, read since, doesn't have it so far. */
  | { kind: 'notArrived' }
  /** No answer came, and Campus Virtual can't be read: it may have it. */
  | { kind: 'unknown' }
  /** No answer came, and Campus Virtual has something else now. */
  | { kind: 'differs' }
  /** The submission isn't the version the student confirmed on any more: nothing was sent. */
  | { kind: 'changed' }
  | { kind: 'reconnect' }
  | { kind: 'notConnected' }
  | { kind: 'unavailable' }
  /** Too many requests at once: nothing was sent. `until`: when it can go again (ms). */
  | { kind: 'wait'; until: number | null }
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
    if (error.status === 429) return { kind: 'wait', until: error.retryAt }
    const body = (error.body ?? {}) as {
      reasons?: string[]
      changed?: boolean
      detail?: string
      reason?: NotEditable
      inputProblems?: InputProblem[]
    }
    switch (error.type) {
      case 'campus-virtual-write-refused':
        return { kind: 'refused', reasons: body.reasons ?? [], changed: body.changed === true }
      case 'campus-virtual-error':
        return { kind: 'refused', reasons: body.detail ? [body.detail] : [], changed: false }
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
  { submission }: CvAssignmentDetail,
  sent: SentFile[],
  /** What Campus Virtual should have now. */
  expected: Sent,
): Receipt {
  return {
    kind,
    at: submission.modifiedAt ? Date.parse(submission.modifiedAt) : Date.now(),
    files: submission.files.map(({ name, bytes }) => ({ name, bytes })),
    sent,
    matches: expected.submits || holds(expected, submission),
    words: submission.text.trim() ? countWords(submission.text) : null,
  }
}

/** After a write: the re-read in the cache, and the lists that change with it re-read too. */
function settle(courseId: number, assignmentId: number, detail: CvAssignmentDetail) {
  queryClient.setQueryData(cvAssignmentKey(courseId, assignmentId), detail)
  void queryClient.invalidateQueries({ queryKey: ['campusVirtual', 'deadlines'] })
  void queryClient.invalidateQueries({ queryKey: ['campusVirtual', 'assignments'] })
}

/** After a failure: when the submission may not be what the page shows, it is read again. */
function fail(courseId: number, assignmentId: number, cmid: number, error: unknown) {
  const failure = failureOf(error)
  if (failure.kind === 'changed' || (failure.kind === 'refused' && failure.changed))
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

/** A hand-in under way, or one whose answer never came. */
interface Job {
  cmid: number
  courseId: number
  assignmentId: number
  expected: Sent
  finish: (detail: CvAssignmentDetail) => void
  /** Campus Virtual has it, by the API's word: what went is no longer to be sent. */
  made: () => void
}
/** The last one of each assignment: an older one says nothing any more. */
const jobs = new Map<number, Job>()
const lost = new Set<Job>()

/** The session couldn't be renewed, so the request didn't leave (`SessionUnavailableError`). */
const neverSent = (error: unknown) =>
  error instanceof Error && error.name === 'SessionUnavailableError'

/** Campus Virtual says whether it has it, now or a little later. */
async function settleLost(job: Job, error: unknown) {
  const { cmid, courseId, assignmentId, expected } = job
  const over = () => jobs.get(cmid) !== job || !lost.has(job)
  const say = (failure: Failure) => set(cmid, { phase: 'failed', failure })
  const made = fateOf(error) === 'made'
  if (made) job.made()
  lost.add(job)
  set(cmid, { phase: 'checking' })
  const end = await lookFor({
    read: () => reread(courseId, assignmentId),
    judge: ({ submission }) => whatBecameOf(expected, submission),
    say: (so) =>
      say(
        made
          ? { kind: 'written' }
          : so === 'unread'
            ? { kind: 'unknown' }
            : // It said no, and what may have been saved before isn't there: its reason counts.
              error instanceof ApiError && error.status < 500
              ? failureOf(error)
              : { kind: 'notArrived' },
      ),
    stopped: over,
  })
  if (!end || over()) return
  lost.delete(job)
  if (end.became === 'there') return job.finish(end.found)
  settle(courseId, assignmentId, end.found)
  say({ kind: 'differs' })
}

/** Reads it again, after one that was handed in but couldn't be read. */
export function readWritten(cmid: number) {
  const job = jobs.get(cmid)
  if (job) void settleLost(job, new ApiError(502, { type: 'campus-virtual-written' }))
}

/** A fresh read, before asking to hand in again: whether it has what went without an answer. */
export function arrivedAfterAll(cmid: number, detail: CvAssignmentDetail): boolean {
  const job = jobs.get(cmid)
  if (!job || !lost.has(job) || whatBecameOf(job.expected, detail.submission) !== 'there')
    return false
  lost.delete(job)
  job.finish(detail)
  return true
}

/**
 * Hands in (or saves a draft): `PUT …/submission` with the handed-in files to keep (by `fileId`)
 * and the new ones (a save sets exactly those) and/or the text, uploading with a real percentage.
 * The API checks it against the rules, saves, and answers Campus Virtual's re-read, which becomes
 * the receipt. If no answer comes after every byte was sent, Campus Virtual says whether it arrived
 * (`lookFor`).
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
  /** Campus Virtual has it, with this text now: what went is no longer to be sent. */
  onDone?: (text: string) => void
}) {
  const controller = new AbortController()
  controllers.set(cmid, controller)
  const added = files?.add ?? []
  const count = added.length
  set(cmid, { phase: 'uploading', loaded: 0, total: 0, count })
  const expected: Sent = {
    before: modifiedAt,
    files: files && [
      ...files.keep.map(({ name, bytes }) => ({ name, bytes })),
      ...added.map((file) => ({ name: cleanName(file.name), bytes: file.size })),
    ],
    text,
    submits: false,
  }
  const sent: SentFile[] = await Promise.all(
    added.map(async (file) => ({
      name: cleanName(file.name),
      bytes: file.size,
      sha256: await sha256(file),
    })),
  )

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
    onDone?.(detail.submission.text)
  }
  let said = false
  const made = () => {
    if (!said) onDone?.(text ?? '')
    said = true
  }
  const job: Job = { cmid, courseId, assignmentId, expected, finish, made }
  jobs.set(cmid, job)
  try {
    const detail = await sendForm<CvAssignmentDetail>('PUT', path, form, {
      signal: controller.signal,
      onProgress: ({ loaded, total }) => {
        // Every byte is out: from here Stop can't call it back.
        uploaded = total > 0 && loaded >= total
        set(cmid, { phase: 'uploading', loaded, total, count })
      },
      onSent: () => {
        uploaded = true
        set(cmid, { phase: 'handing', count })
      },
    })
    finish(detail)
  } catch (error) {
    const stopped = error instanceof DOMException && error.name === 'AbortError'
    // An answer, whatever it says, means that every byte was read.
    const allOut = uploaded || error instanceof ApiError
    if (allOut && (stopped || fateOf(error) !== 'not')) void settleLost(job, error)
    else if (error instanceof TypeError || neverSent(error))
      set(cmid, { phase: 'failed', failure: { kind: 'upload' } })
    else fail(courseId, assignmentId, cmid, error)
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
  const expected: Sent = { before: modifiedAt, files: null, text: null, submits: true }
  const finish = (detail: CvAssignmentDetail) => {
    settle(courseId, assignmentId, detail)
    set(cmid, { phase: 'done', receipt: receiptOf('submitted', detail, [], expected) })
  }
  const made = () => undefined
  const job: Job = { cmid, courseId, assignmentId, expected, finish, made }
  jobs.set(cmid, job)
  // The student confirmed twice: the API is to require it (api #172).
  const body = { acceptStatement, modifiedAt, confirm: true }
  try {
    const detail = unwrap(
      await api.POST(
        '/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/submission/submit-for-grading',
        { params: { path: { courseId, assignmentId } }, body },
      ),
    )
    finish(detail)
  } catch (error) {
    if (neverSent(error)) set(cmid, { phase: 'failed', failure: { kind: 'upload' } })
    else if (fateOf(error) !== 'not') void settleLost(job, error)
    else fail(courseId, assignmentId, cmid, error)
  }
}
