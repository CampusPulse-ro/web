import { onlineManager } from '@tanstack/react-query'
import { wait } from '../../api/once'
import type { CvSubmission } from '../../api/useCampusVirtualActivities'

/** What a hand-in would leave on Campus Virtual. */
export interface Sent {
  /** The submission's `modifiedAt` that the student confirmed on. */
  before: string | null
  /** Every file it would have, by the name Campus Virtual gives it. Null: the files weren't sent. */
  files: { name: string; bytes: number }[] | null
  /** Null: the text wasn't sent. */
  text: string | null
  /** Submitted for grading: nothing is sent but that. */
  submits: boolean
}

/** Line ends and spaces come back as Campus Virtual keeps them. */
const plain = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Whether the submission has exactly what was sent. */
export function holds(sent: Sent, submission: Pick<CvSubmission, 'files' | 'text'>): boolean {
  const { files } = submission
  return (
    (sent.files === null ||
      (files.length === sent.files.length &&
        sent.files.every((file) =>
          files.some((had) => had.name === file.name && had.bytes === file.bytes),
        ))) &&
    (sent.text === null || plain(sent.text) === plain(submission.text))
  )
}

/**
 * What a fresh read says about a hand-in whose answer never came: `there` (it was saved since the
 * student confirmed, and holds what was sent), `missing` (still the version from before) or
 * `other` (changed since, but not into this). A file with the same name and size as before isn't
 * enough: that may be the old one.
 */
export function whatBecameOf(
  sent: Sent,
  submission: Pick<CvSubmission, 'files' | 'text' | 'modifiedAt' | 'status'>,
): 'there' | 'missing' | 'other' {
  if (sent.submits && submission.status === 'submitted') return 'there'
  if (submission.modifiedAt === sent.before) return 'missing'
  return !sent.submits && holds(sent, submission) ? 'there' : 'other'
}

const connected = () =>
  new Promise<void>((resolve) => {
    if (onlineManager.isOnline()) return resolve()
    const stop = onlineManager.subscribe((online) => {
      if (!online) return
      stop()
      resolve()
    })
  })

/** When to look, after the answer didn't come: the API may still be saving what it was sent. */
const LOOKS_MS = [1500, 10_000, 30_000]

/**
 * Looks for a hand-in whose answer never came, the phone app's rule. `say` is told after every look
 * that didn't find it: `missing` once Campus Virtual was read, `unread` while it can't be. It goes
 * on looking after that, so one that is saved late still counts; one never read is looked for once
 * more when there is a connection. `once`: one look, now, decides. Null: it wasn't found, or
 * `stopped()` said that nobody is asking any more.
 */
export async function lookFor<T>({
  read,
  judge,
  say,
  stopped,
  once = false,
}: {
  read: () => Promise<T>
  judge: (found: T) => 'there' | 'missing' | 'other'
  say: (so: 'missing' | 'unread') => void
  stopped: () => boolean
  once?: boolean
}): Promise<{ became: 'there' | 'other'; found: T } | null> {
  let wasRead = false
  const pauses = once ? [() => wait(0)] : [...LOOKS_MS.map((ms) => () => wait(ms)), connected]
  for (const pause of pauses) {
    if (pause === connected && wasRead) return null
    await pause()
    if (stopped()) return null
    const found = await read().catch(() => null)
    if (stopped()) return null
    if (found !== null) {
      wasRead = true
      const became = judge(found)
      if (became !== 'missing') return { became, found }
    }
    say(wasRead ? 'missing' : 'unread')
  }
  return null
}
