/**
 * Attempts that go on while their view is closed: the student looks something up in the app, or
 * reloads the page, and what waits is still sent, and the attempt handed in when its time is up.
 *
 * - One session (`session.ts`) per quiz, which its view attaches to and leaves.
 * - One tab in charge of an attempt, by a lock: two would hand it in twice, the first maybe without
 *   the last answers the other has. Opening its view takes it over; the tab it is taken from stops,
 *   and waits in line in case that one is closed.
 * - A page opened around the end, or after it, hands the attempt in with the kept answers.
 */
import { refreshQuiz, type CvQuizFinish, type CvQuizPage } from '../../api/useCvQuizzes'
import {
  ASK_UNTIL_MS,
  attemptApi,
  CLOSING_MS,
  endSaidBy,
  isHopeless,
  isSignedOut,
  isUntakeable,
  leftOutOf,
  othersFirst,
  refusalOf,
  saysHandIn,
  TAKES_FOR_MS,
  type EndRule,
} from './attemptApi'
import { hasToBeRead, keepEnded, type Ended } from './ended'
import { handIn, inThisBrowser, letOthersGo } from './handIn'
import {
  clearRunningQuiz,
  isOnScreen,
  runningQuiz,
  runningQuizzes,
  setRunningQuiz,
  type RunningQuiz,
} from './running'
import { AttemptSession, type AttemptState } from './session'
import { forgetAttempt, readKept, type Waiting } from './waiting'

/** After a failed read of an attempt that runs without a view: longer each time, then once a minute. */
const TRY_AFTER_MS = [2000, 5000, 15_000, 60_000]

type Quiz = Pick<RunningQuiz, 'cmid' | 'name'>

interface Held extends Quiz {
  session: AttemptSession
  /** Lets go of the attempt, and of its lock; what waits is sent first, or not any more. */
  release: (send?: boolean) => void
}
const held = new Map<number, Held>()
/** Counts the sign-outs: what was on its way for one student doesn't go on for the next. */
let era = 0

const listeners = new Set<(ended: Ended) => void>()
export function onEndedElsewhere(listener: (ended: Ended) => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const say = (ended: Ended) => {
  if (isOnScreen(ended.cmid)) return
  if (hasToBeRead(ended)) keepEnded(ended)
  for (const listener of listeners) listener(ended)
}

/** Runs `work` while this tab is in charge of the attempt; `lost` when another one takes it over. */
async function inCharge(
  attemptId: number,
  how: 'wait' | 'take',
  work: (lost: AbortSignal) => Promise<void>,
): Promise<'done' | 'lost'> {
  const lost = new AbortController()
  if (typeof navigator === 'undefined' || !('locks' in navigator)) {
    await work(lost.signal)
    return 'done'
  }
  try {
    const name = `campuspulse.quiz.${attemptId}`
    await navigator.locks.request(name, { steal: how === 'take' }, () => work(lost.signal))
    return 'done'
  } catch (error) {
    lost.abort()
    if (error instanceof DOMException && error.name === 'AbortError') return 'lost'
    throw error
  }
}

/** Follows a session until its attempt is over, it is let go, or another tab takes it over. */
function follow(quiz: Quiz, session: AttemptSession, lost: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const stop = session.start()
    let last = session.snapshot()
    const note = () => {
      const now = session.snapshot()
      const { attempt, offset } = now
      const grace = attempt.state === 'overdue'
      const endsAt = grace ? attempt.graceEndsAt : attempt.endsAt
      if (!session.isRunning) {
        clearRunningQuiz(quiz.cmid)
        say({ ...quiz, how: now.result ? 'handedIn' : 'abandoned', unsent: numbersOf(now) })
        return finish(true)
      }
      setRunningQuiz({
        ...quiz,
        attemptId: attempt.id,
        endsAt: endsAt ? Date.parse(endsAt) - offset : null,
        offset,
        timed: attempt.timed || grace,
        grace,
        rule: attempt.overdue,
      })
      if (grace && last.attempt.state !== 'overdue')
        say({ ...quiz, how: 'grace', unsent: numbersOf(now) })
      if (now.timeUp === 'reconnect' && last.timeUp !== 'reconnect')
        say({ ...quiz, how: 'reconnect', unsent: [] })
      last = now
    }
    const finish = (send: boolean) => {
      unsubscribe()
      lost.removeEventListener('abort', taken)
      stop(send)
      resolve()
    }
    const taken = () => {
      held.delete(quiz.cmid)
      finish(false)
      session.takenOver()
    }
    const unsubscribe = session.subscribe(note)
    lost.addEventListener('abort', taken)
    held.set(quiz.cmid, { ...quiz, session, release: (send = true) => finish(send) })
    note()
  })
}

const numbersOf = ({ unsent, questions }: AttemptState) =>
  [...unsent.keys()].map((slot) => questions.get(slot)?.number ?? String(slot))

/** The session of a quiz's attempt in this tab, running or just over. */
export const sessionOf = (cmid: number): AttemptSession | null => held.get(cmid)?.session ?? null

/**
 * The attempt the student starts, continues or comes back to, `start` as just read: its session,
 * this tab in charge of it.
 */
export function takeAttempt(quiz: Quiz, start: CvQuizPage): AttemptSession {
  const now = held.get(quiz.cmid)
  if (now?.session.isRunning && now.session.id === start.attempt.id) {
    now.session.show(start)
    return now.session
  }
  now?.release()
  const session = new AttemptSession(start, attemptApi(quiz.cmid, start.attempt.id))
  const { cmid, name } = quiz
  held.set(cmid, { cmid, name, session, release: () => undefined })
  const work = (lost: AbortSignal) => follow({ cmid, name }, session, lost)
  void inCharge(start.attempt.id, 'take', work).then((end) => {
    // The tab that took it may be closed before the attempt ends.
    if (end === 'lost') void goOn(cmid)
  })
  return session
}

/** The view is closed. An attempt that is over has been seen; one that runs goes on. */
export function leaveAttempt(cmid: number) {
  const now = held.get(cmid)
  if (now && !now.session.isRunning) held.delete(cmid)
}

/** Takes care of an attempt that runs without a view, as soon as no other tab does. While it can't be read
 * (no connection, nobody signed in) it is tried again: nobody else would hand it in. */
async function goOn(cmid: number): Promise<void> {
  const known = runningQuiz(cmid)
  if (!known) return
  const { attemptId, name } = known
  const mine = era
  const end = await inCharge(attemptId, 'wait', async (lost) => {
    // It may have ended, or been opened here, while another tab was in charge.
    const current = () => {
      const quiz = runningQuiz(cmid)
      const isOurs = mine === era && !lost.aborted && !held.has(cmid)
      return isOurs && quiz?.attemptId === attemptId ? quiz : null
    }
    const api = attemptApi(cmid, attemptId)
    let quiz = current()
    let start: CvQuizPage | null = null
    let closing = !!quiz && !quiz.grace && (quiz.endsAt ?? Infinity) - Date.now() < CLOSING_MS
    for (let tries = 0; quiz && !start; quiz = current()) {
      if (closing && !(await handInKept(quiz))) return
      closing = false
      const known = quiz
      try {
        start = await api.readPage().catch(async (error: unknown) => {
          if (refusalOf(error) !== 'notInProgress' || !current()) throw error
          await endedElsewhere(known)
          return null
        })
        if (!start) return
      } catch (error) {
        if (!current()) return
        if (isHopeless(error)) return clearRunningQuiz(cmid)
        closing = saysHandIn(error) && !quiz.grace
        if (closing) {
          // The end may have been moved since; it is close now, whatever the clock here says.
          const end = Date.parse(endSaidBy(error) ?? '') - quiz.offset
          if (end) setRunningQuiz({ ...quiz, endsAt: Math.min(end, Date.now() + CLOSING_MS) })
          continue
        }
        // Refused for a reason that time doesn't change: the attempt's own view says it.
        if (isUntakeable(error) && !saysHandIn(error)) return
        const { isOnline, backOnline, signedInAgain, pause } = inThisBrowser
        if (!isOnline()) await backOnline()
        else if (isSignedOut(error)) await signedInAgain()
        else await pause(TRY_AFTER_MS[Math.min(tries++, TRY_AFTER_MS.length - 1)])
      }
    }
    if (!start || !quiz) return
    const { state } = start.attempt
    if (state === 'finished' || state === 'abandoned') return endedElsewhere(quiz, state)
    await follow({ cmid, name }, new AttemptSession(start, api), lost)
  })
  if (end === 'lost' && mine === era) void goOn(cmid)
}

const numberOf = ([slot, { ready }]: [number, Waiting]) => ready?.number ?? String(slot)

/** Ended while no page was open here (`state`; unless given, the quiz's card says it): submitted on another
 * device, handed in from here and the answer lost, or not at all. News is that it doesn't count, and
 * answers that aren't in: asked to end once more, the API says which. */
async function endedElsewhere(
  { cmid, attemptId, name }: RunningQuiz,
  state?: 'finished' | 'abandoned',
) {
  const mine = era
  const api = attemptApi(cmid, attemptId)
  const isLost =
    (state ?? (await api.quiz()).attempts.find(({ id }) => id === attemptId)?.state) === 'abandoned'
  const { waiting } = readKept(attemptId)
  const answers = [...waiting.values()].flatMap(({ ready }) => (ready ? [ready.answer] : []))
  const asked = { confirm: false, timeUp: true, answers, filesKept: [] }
  const out =
    answers.length > 0
      ? await api
          .finish(asked)
          .then((over) => leftOutOf(over, [...waiting.keys()]))
          .catch(() => [...waiting.keys()])
      : []
  if (mine !== era) return
  const unsent = [...waiting].filter(([slot, { ready }]) => !ready || out.includes(slot))
  forgetAttempt(attemptId)
  clearRunningQuiz(cmid)
  if (isLost || unsent.length > 0)
    say({ cmid, name, how: isLost ? 'abandoned' : 'elsewhere', unsent: unsent.map(numberOf) })
}

/** An attempt found with nothing left but to hand it in (the quiz's own word, `handIn`): from here, unless
 * another tab does. */
export async function handInFound(
  quiz: Quiz,
  attemptId: number,
  endsAt: string | null,
  rule: EndRule,
) {
  // The API says so from `CLOSING_MS` before the end, whatever the clock here says.
  const soon = Math.min(Date.parse(endsAt ?? '') || 0, Date.now() + CLOSING_MS)
  const known = runningQuiz(quiz.cmid)
  // Known from before it got more time: the end the quiz says counts.
  const isKnown = known?.attemptId === attemptId
  if (!isKnown || (known.endsAt !== null && known.endsAt < soon))
    setRunningQuiz({
      ...quiz,
      attemptId,
      endsAt: soon,
      offset: 0,
      timed: true,
      grace: false,
      rule: rule ?? (isKnown ? known.rule : null),
    })
  if (!held.has(quiz.cmid)) await goOn(quiz.cmid)
}

/** What the quiz says of an attempt that is about to be handed in from here without an answer: that it is
 * over, or has got more time. Null: nothing new. */
async function newsOf(quiz: RunningQuiz) {
  const { attempts } = await attemptApi(quiz.cmid, quiz.attemptId).quiz()
  const listed = attempts.find(({ id }) => id === quiz.attemptId)
  if (listed?.state === 'finished' || listed?.state === 'abandoned') return listed.state
  if (listed?.state === 'overdue') return 'extended'
  return listed && !listed.handIn ? 'extended' : null
}

/**
 * The page was opened as the attempt's time runs out, or after: it is handed in with the answers kept in
 * this browser. Without any too, because a quiz may not count an attempt that nobody handed in. True: it
 * isn't over after all, or only its grace period is left.
 */
async function handInKept(quiz: RunningQuiz): Promise<boolean> {
  const { cmid, attemptId, name } = quiz
  const mine = era
  const signedOut = () => mine !== era
  const endsAt = quiz.endsAt ?? 0
  const longAgo = Date.now() > endsAt + TAKES_FOR_MS
  const kept = [...readKept(attemptId).waiting].filter(([, { refused }]) => !refused)
  // Those kept by an older version can't be sent without their question. None, once it takes no more.
  let sent = kept.filter(([, { ready }]) => ready)
  await inThisBrowser.pause(Math.min(CLOSING_MS, Math.max(0, endsAt - Date.now())))
  // Without anything to send, other devices go first.
  if (kept.length === 0 && Date.now() < endsAt + ASK_UNTIL_MS) {
    const wait = endsAt + othersFirst(quiz.rule) - Date.now()
    const news = await letOthersGo(wait, () => newsOf(quiz))
    if (signedOut()) return false
    if (news === 'extended') return true
    if (news !== null) {
      await endedElsewhere(quiz, news)
      refreshQuiz(cmid)
      return false
    }
  }
  let early = false
  let asked = false
  const ended = await handIn<CvQuizFinish>({
    ...inThisBrowser,
    finish: async () => {
      if (signedOut()) throw new Error('Signed out')
      early = false
      const answers = sent.map(([, { ready }]) => ready!.answer)
      try {
        const body = { confirm: false, timeUp: true, answers, filesKept: [] }
        const finished = await attemptApi(cmid, attemptId).finish(body)
        if (finished.state === 'inProgress') throw new Error('The attempt is still in progress')
        return finished
      } catch (error) {
        early = refusalOf(error) === 'timeNotUp'
        if (!early && isUntakeable(error)) sent = []
        throw error
      }
    },
    look: () => Promise.resolve(early ? 'extended' : 'running'),
    hopeless: (error) => signedOut() || isHopeless(error),
    say: (how) => {
      if (how === 'reconnect' && !asked) say({ cmid, name, how, unsent: [] })
      asked ||= how === 'reconnect'
    },
  })
  if (signedOut()) return false
  if (ended === 'extended') {
    // Too early: the end is read next. Should the clock here be ahead, it isn't asked over and over.
    await inThisBrowser.pause(1000)
    return true
  }
  const over = typeof ended === 'object' ? ended : null
  const went = sent.map(([slot]) => slot)
  const out = over ? leftOutOf(over, went) : went
  const left = kept.filter(([slot]) => !went.includes(slot) || out.includes(slot))
  const unsent = left.map(numberOf)
  const isOver = ended === 'overdue' || !!over
  if (isOver)
    forgetAttempt(
      attemptId,
      left.map(([slot]) => slot),
    )
  if (ended === 'overdue' || over?.state === 'overdue') {
    setRunningQuiz({ ...quiz, endsAt: null, grace: true })
    say({ cmid, name, how: 'grace', unsent })
    return true
  }
  clearRunningQuiz(cmid)
  refreshQuiz(cmid)
  const how = over?.state === 'finished' ? 'handedIn' : over ? 'abandoned' : 'unknown'
  // Long ago, that it was handed in with everything isn't news.
  if (!longAgo || how === 'abandoned' || unsent.length > 0) say({ cmid, name, how, unsent })
  return false
}

/** The student signs out: nothing of an attempt is sent, handed in or kept from here any more. */
export function stopAttempts() {
  era++
  for (const { release } of [...held.values()]) release(false)
  held.clear()
}

/** The page is opened: attempts that were running when it was closed go on. */
export function resumeAttempts() {
  for (const { cmid } of runningQuizzes()) if (!held.has(cmid)) void goOn(cmid)
}
