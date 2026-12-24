import { useSyncExternalStore } from 'react'
import { keptList } from './keptList'
import { isAnyOnScreen, onRunningChange, type RunningQuiz } from './running'

/** How an attempt ended while the student was elsewhere in the app, or what it needs of them to end. */
export interface Ended extends Pick<RunningQuiz, 'cmid' | 'name'> {
  how: 'handedIn' | 'grace' | 'abandoned' | 'unknown' | 'reconnect' | 'elsewhere'
  /** The questions whose last answers Campus Virtual may not have, as the student knows them. */
  unsent: string[]
}

const kept = keptList<Ended>('campuspulse.quiz.ended')

/** That an attempt doesn't count, or that answers may be missing, stays until the student has read it, also
 * across a reload: a teacher can help only while there's time. */
export const hasToBeRead = ({ how, unsent }: Ended) =>
  how === 'abandoned' || (how !== 'grace' && unsent.length > 0)

export const keepEnded = (ended: Ended) =>
  kept.write([...kept.read().filter(({ cmid }) => cmid !== ended.cmid), ended])

/** The student has read it. */
export const forgetEnded = (cmid: number) =>
  kept.write(kept.read().filter((ended) => ended.cmid !== cmid))

/** The next one to read; none while an attempt is being taken, which it would cover. */
export const endedToRead = (): Ended | null => (isAnyOnScreen() ? null : (kept.read()[0] ?? null))

function subscribe(listener: () => void) {
  const stops = [kept.onChange(listener), onRunningChange(listener)]
  return () => stops.forEach((stop) => stop())
}
export const useEndedToRead = () => useSyncExternalStore(subscribe, endedToRead)
