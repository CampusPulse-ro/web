import { useSyncExternalStore } from 'react'

/**
 * The quiz attempt running in the app, if any, so the student can leave its view (another course,
 * a file, another page) and come back from anywhere (`RunningQuizChip`): the attempt keeps running
 * on Campus Virtual meanwhile, as it does when a student switches windows on the website. Kept on
 * the device, so a reload keeps the way back; the quiz's own read clears it once the attempt ended.
 */
export interface RunningQuiz {
  cmid: number
  name: string
  /** When the attempt ends, on this device's clock (null: it doesn't). */
  endsAt: number | null
  /** It has a time limit; without one, `endsAt` is when the quiz closes. */
  timed: boolean
}

const HOUR = 3_600_000

/** The time left that is worth counting down: a time limit's, or the last hour before the quiz closes
 * (which may be a week away). */
export const countdown = (left: number | null, timed: boolean): number | null =>
  left !== null && (timed || left < HOUR) ? Math.max(0, left) : null

const KEY = 'campuspulse.quiz.running'
const listeners = new Set<() => void>()
let cache: { raw: string | null; value: RunningQuiz | null } = { raw: null, value: null }
/** The attempts whose view is on screen now (the chip then has nothing to add). */
const onScreen = new Set<number>()
let screenVersion = 0
/** The chip's tap: the quiz panel continues the attempt by itself when it opens. */
let resumeIntent: number | null = null

const emit = () => {
  for (const listener of listeners) listener()
}

function read(): RunningQuiz | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return null
  }
  if (raw !== cache.raw) {
    let value: RunningQuiz | null = null
    try {
      value = raw ? (JSON.parse(raw) as RunningQuiz) : null
    } catch {
      value = null
    }
    cache = { raw, value }
  }
  return cache.value
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** The attempt that is running, if any. */
export const runningQuiz = read

export function setRunningQuiz(quiz: RunningQuiz) {
  try {
    localStorage.setItem(KEY, JSON.stringify(quiz))
  } catch {
    // Without storage the chip just doesn't show.
  }
  emit()
}

/** The attempt of `cmid` ended (or was never running): no way back to show. */
export function clearRunningQuiz(cmid: number) {
  if (read()?.cmid !== cmid) return
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing kept, nothing to clear.
  }
  emit()
}

export function markAttemptOnScreen(cmid: number, shown: boolean) {
  if (shown) onScreen.add(cmid)
  else onScreen.delete(cmid)
  screenVersion++
  emit()
}

export function requestResume(cmid: number) {
  resumeIntent = cmid
}

/** True once, right after the chip asked to continue this quiz's attempt. */
export function takeResume(cmid: number): boolean {
  if (resumeIntent !== cmid) return false
  resumeIntent = null
  return true
}

/** The running attempt to offer a way back to: none while its own view is on screen. */
export function useRunningQuiz(): RunningQuiz | null {
  const running = useSyncExternalStore(subscribe, read, () => null)
  const version = useSyncExternalStore(
    subscribe,
    () => screenVersion,
    () => 0,
  )
  void version
  return running && !onScreen.has(running.cmid) ? running : null
}
