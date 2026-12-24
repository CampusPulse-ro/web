/**
 * The connect this tab started: its passport and where the student was. Kept in sessionStorage
 * (this tab only, gone with it) while the tab is away on Campus Virtual, and taken once when
 * Moodle's answer comes back (`callback.ts`), or when the student comes back without one
 * (`CampusVirtualConnect`). Never the token.
 */
import { keptPath, newPassport } from './launch'

export interface Attempt {
  passport: string
  /** The app path to come back to (`/profile`, `/courses?x=1`). */
  returnTo: string
  startedAt: number
}

const key = 'campuspulse.campusVirtualConnect'
/** Older than this, an attempt is not the one an answer belongs to any more. */
const attemptLifetimeMs = 30 * 60_000

/** Only a path inside this app: never `//evil.example` or a full URL. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/today'
  return ['/\\', '/campus-virtual/', keptPath].some((start) => value.startsWith(start))
    ? '/today'
    : value
}

/** Starts an attempt (replacing an older one) and returns it. Null when storage is blocked: the
 * answer couldn't be checked, so the connect can't start. */
export function startAttempt(returnTo: string): Attempt | null {
  const attempt: Attempt = {
    passport: newPassport(),
    returnTo: safeReturnTo(returnTo),
    startedAt: Date.now(),
  }
  try {
    sessionStorage.setItem(key, JSON.stringify(attempt))
    return attempt
  } catch {
    return null
  }
}

function read(): Attempt | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    if (
      typeof value === 'object' &&
      value !== null &&
      'passport' in value &&
      'returnTo' in value &&
      'startedAt' in value &&
      typeof value.passport === 'string' &&
      typeof value.startedAt === 'number'
    ) {
      return {
        passport: value.passport,
        returnTo: safeReturnTo(value.returnTo),
        startedAt: value.startedAt,
      }
    }
    return null
  } catch {
    return null
  }
}

/** The attempt still waiting for its answer, if any (left in place). */
export function pendingAttempt(): Attempt | null {
  const attempt = read()
  return attempt && Date.now() - attempt.startedAt < attemptLifetimeMs ? attempt : null
}

/** Takes the attempt: it can be answered once. */
export function takeAttempt(): Attempt | null {
  const attempt = pendingAttempt()
  dropAttempt()
  return attempt
}

export function dropAttempt() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // Nothing stored.
  }
}
