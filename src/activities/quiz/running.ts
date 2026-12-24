import { useEffect, useState, useSyncExternalStore } from 'react'
import type { EndRule } from './attemptApi'

/**
 * The quiz attempts running in the app, so the student can leave an attempt's view (another course, a
 * file, another page) and come back from anywhere (`RunningQuizChip`), and so that every tab knows
 * when an attempt is about to end (`quiet.ts`). The attempt keeps running on Campus Virtual meanwhile,
 * as it does when a student switches windows on the website. Kept on the device, so a reload keeps the
 * way back; `keeping.ts` writes it, and the quiz's own read clears one that ended somewhere else.
 */
export interface RunningQuiz {
  cmid: number
  attemptId: number
  name: string
  /** When the attempt (or its grace period) ends, on this device's clock (null: it doesn't). */
  endsAt: number | null
  /** The server's clock against this device's. */
  offset: number
  /** It has a time limit; without one, `endsAt` is when the quiz closes. */
  timed: boolean
  /** Its time ran out, and it can only be submitted. */
  grace: boolean
  /** What becomes of it at its end (none: kept by an older version). Once a quiz has closed, Moodle doesn't
   * say it any more (but in a grace period): what was known before counts. */
  rule?: EndRule
}

const HOUR = 3_600_000
/** How long "time's up" stays before the way back goes. The attempt itself is `keeping.ts`'s to end, and
 * to forget: hidden, it may still have to be handed in, or its answers told of. */
const TIME_UP_SHOWN_MS = 120_000
const isShown = ({ endsAt }: RunningQuiz, now: number) =>
  endsAt === null || now <= endsAt + TIME_UP_SHOWN_MS

/** The time left that is worth counting down: a time limit's, or the last hour before the quiz closes
 * (which may be a week away). */
export const countdown = (left: number | null, timed: boolean): number | null =>
  left !== null && (timed || left < HOUR) ? Math.max(0, left) : null

const KEY = 'campuspulse.quiz.running'
const none: RunningQuiz[] = []
const listeners = new Set<() => void>()
let cache: { raw: string | null; value: RunningQuiz[] } = { raw: null, value: none }
/** Where the browser keeps nothing: for as long as the page lives. */
let memory: string | null = null
/** The attempts whose view is on screen now (the chip then has nothing to add). */
const onScreen = new Set<number>()
let screenVersion = 0
/** The chip's tap: the quiz panel continues the attempt by itself when it opens. */
let resumeIntent: number | null = null

const emit = () => {
  for (const listener of listeners) listener()
}

/** Every attempt running, the one that ends first at the head. */
export function runningQuizzes(): RunningQuiz[] {
  let raw = memory
  try {
    raw ??= localStorage.getItem(KEY)
  } catch {
    // Only what the page keeps.
  }
  if (raw !== cache.raw) {
    let value = none
    try {
      const kept: unknown = JSON.parse(raw ?? '[]')
      // An older version kept one, without its attempt.
      if (Array.isArray(kept)) value = kept as RunningQuiz[]
    } catch {
      // Unreadable: nothing is known to run.
    }
    cache = { raw, value }
  }
  return cache.value
}

export const runningQuiz = (cmid: number) => runningQuizzes().find((quiz) => quiz.cmid === cmid)

function write(quizzes: RunningQuiz[]) {
  const ends = ({ endsAt }: RunningQuiz) => endsAt ?? Infinity
  const raw = quizzes.length > 0 ? JSON.stringify(quizzes.sort((a, b) => ends(a) - ends(b))) : null
  if (raw === cache.raw) return
  memory = null
  try {
    if (raw === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, raw)
  } catch {
    memory = raw
  }
  emit()
}

/** Hears of every change, from other tabs too. */
export function onRunningChange(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export const setRunningQuiz = (quiz: RunningQuiz) =>
  write([...runningQuizzes().filter(({ cmid }) => cmid !== quiz.cmid), quiz])

/** The attempt of `cmid` ended (or was never running): no way back to show. */
export function clearRunningQuiz(cmid: number) {
  if (runningQuiz(cmid)) write(runningQuizzes().filter((quiz) => quiz.cmid !== cmid))
}

export function markAttemptOnScreen(cmid: number, shown: boolean) {
  if (shown) onScreen.add(cmid)
  else onScreen.delete(cmid)
  screenVersion++
  emit()
}

export const isOnScreen = (cmid: number) => onScreen.has(cmid)

export function requestResume(cmid: number) {
  resumeIntent = cmid
}

/** True once, right after the chip asked to continue this quiz's attempt. */
export function takeResume(cmid: number): boolean {
  if (resumeIntent !== cmid) return false
  resumeIntent = null
  return true
}

/** The running attempt to offer a way back to: the first to end that isn't on screen, and didn't end a
 * while ago. */
export function useRunningQuiz(): RunningQuiz | null {
  const [now, setNow] = useState(() => Date.now())
  const running = useSyncExternalStore(onRunningChange, runningQuizzes, () => none)
  const version = useSyncExternalStore(
    onRunningChange,
    () => screenVersion,
    () => 0,
  )
  void version
  const offered = running.find((quiz) => !onScreen.has(quiz.cmid) && isShown(quiz, now)) ?? null
  const endsAt = offered?.endsAt ?? null
  useEffect(() => {
    if (endsAt === null) return
    const over = Math.min(endsAt + TIME_UP_SHOWN_MS + 1 - Date.now(), 2_000_000_000)
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, over))
    return () => window.clearTimeout(timer)
  }, [endsAt, now])
  return offered
}
