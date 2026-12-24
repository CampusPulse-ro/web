import { onlineManager } from '@tanstack/react-query'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { QuizServer } from '../../test/quizServer'

let server: QuizServer
vi.mock('./attemptApi', async (original) => ({
  ...(await original<typeof import('./attemptApi')>()),
  attemptApi: () => server.api,
}))

/** The browser's locks, for every tab: one holder, a line, and `steal`. */
class Locks {
  private held = new Map<string, { free: () => void; lose: (error: Error) => void }>()
  private lines = new Map<string, (() => void)[]>()
  request = (name: string, { steal }: { steal?: boolean }, work: () => Promise<unknown>) =>
    new Promise<unknown>((resolve, reject) => {
      const start = () => {
        const mine = { free: () => undefined as void, lose: reject }
        this.held.set(name, mine)
        void work().then((value) => {
          resolve(value)
          if (this.held.get(name) === mine) this.next(name)
        }, reject)
      }
      const now = this.held.get(name)
      if (now && steal) {
        now.lose(new DOMException('stolen', 'AbortError'))
        start()
      } else if (now) this.lines.set(name, [...(this.lines.get(name) ?? []), start])
      else start()
    })
  /** The tab that holds it is closed. */
  next(name: string) {
    this.held.delete(name)
    this.lines.get(name)?.shift()?.()
  }
}
let locks: Locks

const SECOND = 1000
const MINUTE = 60 * SECOND
const QUIZ = { cmid: 80, name: 'Quiz 3' }
const LOCK = 'campuspulse.quiz.7'
const text = (value: string) => ({ text: value, unit: null })
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const at = (ms: number) => Date.now() + ms

/** A tab of the app; `ended` is what it told the student who was elsewhere in it. */
async function tab() {
  vi.resetModules()
  const keeping = await import('./keeping')
  const running = await import('./running')
  const { endedToRead, forgetEnded } = await import('./ended')
  const ended: unknown[] = []
  keeping.onEndedElsewhere((how) => ended.push(how))
  return { ...keeping, ...running, endedToRead, forgetEnded, ended }
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-15T10:00:00Z') })
  localStorage.clear()
  onlineManager.setOnline(true)
  locks = new Locks()
  vi.stubGlobal('navigator', { onLine: true, locks })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('an attempt whose view is closed', () => {
  it('goes on: what waits is sent, and it is handed in at its end with the last answers', async () => {
    server = new QuizServer(at(5 * MINUTE))
    const { takeAttempt, leaveAttempt, sessionOf, runningQuizzes, ended } = await tab()
    const session = takeAttempt(QUIZ, server.page())
    session.setDraft(1, text('typed, then left'))
    leaveAttempt(QUIZ.cmid)
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('typed, then left')
    expect(runningQuizzes()).toMatchObject([{ ...QUIZ, attemptId: 7, grace: false }])
    // Changed three seconds before the end, from a view opened again and left.
    await wait(5 * MINUTE - 8 * SECOND)
    sessionOf(QUIZ.cmid)?.setDraft(1, text('the last word'))
    await wait(20 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'the last word'])
    expect(ended).toEqual([{ ...QUIZ, how: 'handedIn', unsent: [] }])
    expect(runningQuizzes()).toEqual([])
    // Its result is there to look at, once.
    expect(sessionOf(QUIZ.cmid)?.snapshot().result?.state).toBe('finished')
    leaveAttempt(QUIZ.cmid)
    expect(sessionOf(QUIZ.cmid)).toBeNull()
  })

  it('isn’t read again to come back to: the same session shows', async () => {
    server = new QuizServer(at(5 * MINUTE))
    const { takeAttempt, leaveAttempt, sessionOf } = await tab()
    const session = takeAttempt(QUIZ, server.page())
    leaveAttempt(QUIZ.cmid)
    expect(sessionOf(QUIZ.cmid)).toBe(session)
    expect(takeAttempt(QUIZ, server.page())).toBe(session)
  })

  it('stops when the student signs out: nothing is sent, handed in or kept from here', async () => {
    server = new QuizServer(at(MINUTE))
    const { takeAttempt, leaveAttempt, ended } = await tab()
    const { forgetAccount } = await import('../../auth/onDevice')
    const session = takeAttempt(QUIZ, server.page())
    await wait(SECOND)
    session.setDraft(1, text('not saved yet'))
    leaveAttempt(QUIZ.cmid)
    server.calls.length = 0
    void forgetAccount()
    await wait(5 * MINUTE)
    expect(server.calls).toEqual([])
    expect(ended).toEqual([])
    expect({ ...localStorage }).toEqual({})
  })

  it('says that the grace period has begun: only the student can submit then', async () => {
    server = new QuizServer(at(MINUTE), 'grace')
    const { takeAttempt, leaveAttempt, runningQuizzes, ended } = await tab()
    takeAttempt(QUIZ, server.page())
    leaveAttempt(QUIZ.cmid)
    await wait(MINUTE + 15 * SECOND)
    expect(ended).toEqual([{ ...QUIZ, how: 'grace', unsent: [] }])
    expect(runningQuizzes()).toMatchObject([{ grace: true }])
  })

  it('says when the grace period ran out too, once Campus Virtual says that the attempt is over', async () => {
    server = new QuizServer(at(MINUTE), 'grace')
    const { takeAttempt, leaveAttempt, runningQuizzes, ended } = await tab()
    takeAttempt(QUIZ, server.page())
    leaveAttempt(QUIZ.cmid)
    await wait(11 * MINUTE + 5 * SECOND)
    expect(ended).toHaveLength(1)
    await wait(90 * SECOND)
    expect(ended.at(-1)).toEqual({ ...QUIZ, how: 'abandoned', unsent: [] })
    expect(runningQuizzes()).toEqual([])
  })
})

describe('a page that is opened again', () => {
  /** A tab with an answer that couldn't be sent, closed. */
  async function closedWith(answer: string) {
    const first = await tab()
    const session = first.takeAttempt(QUIZ, server.page())
    await wait(SECOND)
    session.setDraft(1, text(answer))
    // Gone with its timers, before the answer was sent: nothing of it runs any more.
    vi.clearAllTimers()
    server.calls.length = 0
    locks.next(LOCK)
  }

  it('sends what was kept, without its view', async () => {
    server = new QuizServer(at(10 * MINUTE))
    await closedWith('kept')
    const { resumeAttempts } = await tab()
    resumeAttempts()
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('kept')
  })

  it('right after the end, hands in with the kept answers before anything reads the attempt', async () => {
    server = new QuizServer(at(MINUTE))
    await closedWith('kept')
    await wait(75 * SECOND)
    const { resumeAttempts, ended } = await tab()
    resumeAttempts()
    await wait(5 * SECOND)
    expect(server.calls[0]).toBe('finish')
    expect([server.state, server.text(1)]).toEqual(['finished', 'kept'])
    expect(ended).toEqual([{ ...QUIZ, how: 'handedIn', unsent: [] }])
  })

  it('long after the end, still hands it in, and says that the last answers may be missing', async () => {
    server = new QuizServer(at(MINUTE), 'grace')
    await closedWith('kept')
    await wait(10 * MINUTE)
    const { resumeAttempts, runningQuizzes, ended } = await tab()
    resumeAttempts()
    await wait(SECOND)
    // Nobody else would have begun its grace period.
    expect(server.state).toBe('overdue')
    expect(ended).toEqual([{ ...QUIZ, how: 'grace', unsent: ['1'] }])
    expect(runningQuizzes()).toMatchObject([{ grace: true }])
  })

  it('long after the end, is no news when nothing is missing', async () => {
    server = new QuizServer(at(MINUTE))
    const first = await tab()
    first.takeAttempt(QUIZ, server.page())
    await wait(SECOND)
    vi.clearAllTimers()
    locks.next(LOCK)
    await wait(10 * MINUTE)
    const { resumeAttempts, runningQuizzes, ended } = await tab()
    resumeAttempts()
    await wait(SECOND)
    expect([server.state, ended, runningQuizzes()]).toEqual(['finished', [], []])
  })

  it('forgets an attempt that was submitted on another device meanwhile', async () => {
    server = new QuizServer(at(10 * MINUTE))
    await closedWith('kept')
    server.state = 'finished'
    const { resumeAttempts, runningQuizzes, ended } = await tab()
    resumeAttempts()
    await wait(SECOND)
    expect(runningQuizzes()).toEqual([])
    // Asked to end once more, the API says that this answer isn't in.
    expect(server.calls).toEqual(['readPage', 'quiz', 'finish'])
    expect(ended).toEqual([{ ...QUIZ, how: 'elsewhere', unsent: ['1'] }])
  })

  it('says nothing of answers that are in: only the word that they are was lost', async () => {
    server = new QuizServer(at(MINUTE))
    await closedWith('kept')
    await wait(61 * SECOND)
    server.phoneHandsIn(1, 'kept', Date.now())
    const { resumeAttempts, runningQuizzes, ended } = await tab()
    await wait(10 * MINUTE)
    resumeAttempts()
    await wait(SECOND)
    expect(runningQuizzes()).toEqual([])
    expect(ended).toEqual([])
  })

  it('hands in an attempt that it never had, when the quiz says that nothing else is left', async () => {
    server = new QuizServer(at(MINUTE), 'abandon')
    await wait(55 * SECOND)
    const { handInFound, ended } = await tab()
    void handInFound(QUIZ, 7, new Date(at(5 * SECOND)).toISOString(), 'autoAbandon')
    await wait(4 * SECOND)
    expect(server.calls).toEqual([])
    // Other devices go first; the quiz itself can be asked.
    await wait(3 * SECOND)
    expect(server.calls).toEqual(['quiz'])
    await wait(3 * SECOND)
    expect(server.calls).toEqual(['quiz', 'finish'])
    expect(ended).toHaveLength(1)
  })

  it.each([
    ['40 minutes behind', 40 * MINUTE],
    ['40 minutes ahead', -40 * MINUTE],
  ])('hands it in on time also with a clock that is %s', async (_, ahead) => {
    server = new QuizServer(at(MINUTE), 'abandon')
    server.ahead = ahead
    await wait(54 * SECOND)
    const { handInFound } = await tab()
    const said = new Date(server.endsAt! + ahead).toISOString()
    void handInFound(QUIZ, 7, said, 'autoAbandon')
    await wait(20 * SECOND)
    expect(server.state).toBe('finished')
  })

  it('goes by the rule kept here when the quiz has closed, and doesn’t say it any more', async () => {
    server = new QuizServer(at(MINUTE), 'abandon')
    server.closes = true
    const first = await tab()
    first.takeAttempt(QUIZ, server.page())
    await wait(SECOND)
    vi.clearAllTimers()
    locks.next(LOCK)
    server.calls.length = 0
    await wait(60 * SECOND)
    const { handInFound } = await tab()
    void handInFound(QUIZ, 7, new Date(server.endsAt!).toISOString(), null)
    await wait(4 * SECOND)
    expect([server.calls, server.state]).toEqual([['quiz', 'finish'], 'finished'])
  })

  it('from a card with a later end than the one kept here, goes by the later one', async () => {
    server = new QuizServer(at(MINUTE))
    await closedWith('kept')
    server.endsAt = at(2 * MINUTE)
    await wait(2 * MINUTE - 6 * SECOND)
    const { handInFound } = await tab()
    void handInFound(QUIZ, 7, new Date(server.endsAt).toISOString(), 'autoSubmit')
    await wait(5 * SECOND)
    expect(server.calls).not.toContain('finish')
    await wait(2 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'kept'])
  })

  it.each([
    ['just before the end it knows', 6 * SECOND, 5 * SECOND, true],
    ['after it, with an answer', 5 * MINUTE, 7 * SECOND, true],
    ['after it, with nothing to send', 5 * MINUTE, 7 * SECOND, false],
  ])('waits for an end that was moved meanwhile: opened %s', async (_, more, before, hasKept) => {
    server = new QuizServer(at(MINUTE))
    if (hasKept) await closedWith('kept')
    else {
      const first = await tab()
      first.takeAttempt(QUIZ, server.page())
      await wait(SECOND)
      vi.clearAllTimers()
      locks.next(LOCK)
    }
    const known = server.endsAt!
    server.endsAt = known + more
    await wait((more < MINUTE ? known : server.endsAt) - Date.now() - before)
    const { resumeAttempts } = await tab()
    resumeAttempts()
    // On the phone the student writes until the end.
    await wait(server.endsAt - Date.now() - SECOND)
    server.elsewhere(2, 'the last word')
    expect(server.state).toBe('inProgress')
    await wait(20 * SECOND)
    expect([server.state, server.text(1), server.text(2)]).toEqual([
      'finished',
      hasKept ? 'kept' : '',
      'the last word',
    ])
  })

  describe('and finds that it doesn’t count: always told', () => {
    it.each([
      ['with everything saved', 'abandon', false],
      ['with an answer that wasn’t', 'abandon', true],
      ['closed in its grace period', 'grace', false],
    ] as const)('%s', async (_, rule, hasUnsent) => {
      server = new QuizServer(at(MINUTE), rule)
      if (hasUnsent) await closedWith('kept')
      else {
        const first = await tab()
        first.takeAttempt(QUIZ, server.page())
        await wait(rule === 'grace' ? 80 * SECOND : SECOND)
        vi.clearAllTimers()
        locks.next(LOCK)
      }
      await wait(20 * MINUTE)
      server.state = 'abandoned'
      const { resumeAttempts, runningQuizzes, ended, endedToRead } = await tab()
      resumeAttempts()
      await wait(5 * SECOND)
      const told = { ...QUIZ, how: 'abandoned', unsent: hasUnsent ? ['1'] : [] }
      expect(ended).toEqual([told])
      expect(runningQuizzes()).toEqual([])
      // Also on a page opened later, until the student has read it.
      expect(endedToRead()).toEqual(told)
      const later = await tab()
      expect(later.endedToRead()).toEqual(told)
      later.forgetEnded(QUIZ.cmid)
      expect(later.endedToRead()).toBeNull()
    })

    it('also when the quiz’s card can’t be read at first', async () => {
      server = new QuizServer(at(MINUTE), 'abandon')
      await closedWith('kept')
      await wait(20 * MINUTE)
      server.state = 'abandoned'
      server.fault('quiz', 'gateway')
      const { resumeAttempts, ended } = await tab()
      resumeAttempts()
      await wait(5 * SECOND)
      expect(ended).toEqual([{ ...QUIZ, how: 'abandoned', unsent: ['1'] }])
    })
  })

  it('without a connection, goes on as soon as there is one', async () => {
    server = new QuizServer(at(MINUTE))
    await closedWith('kept')
    onlineManager.setOnline(false)
    server.fault('readPage', 'gateway')
    const { resumeAttempts } = await tab()
    resumeAttempts()
    await wait(20 * SECOND)
    onlineManager.setOnline(true)
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('kept')
    await wait(60 * SECOND)
    expect(server.state).toBe('finished')
  })

  it('after a gateway error, tries again', async () => {
    server = new QuizServer(at(MINUTE))
    await closedWith('kept')
    server.fault('readPage', 'gateway')
    const { resumeAttempts } = await tab()
    resumeAttempts()
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('kept')
  })

  it('whose session ended by itself keeps the answers, and hands in after the next sign-in', async () => {
    server = new QuizServer(at(MINUTE))
    await closedWith('kept')
    await wait(65 * SECOND)
    const { finish } = server.api
    server.api.finish = () => Promise.reject(new ApiError(401, null))
    const { resumeAttempts, ended } = await tab()
    const { sessionBegan } = await import('../../api/client')
    resumeAttempts()
    await wait(10 * SECOND)
    expect(ended).toEqual([])
    server.api.finish = finish
    sessionBegan()
    await wait(SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'kept'])
    expect(ended).toEqual([{ ...QUIZ, how: 'handedIn', unsent: [] }])
  })

  it('asks for a new connection to Campus Virtual once, and hands in when it is there', async () => {
    server = new QuizServer(at(MINUTE))
    await closedWith('kept')
    await wait(65 * SECOND)
    const { finish } = server.api
    server.api.finish = () =>
      Promise.reject(new ApiError(409, { type: 'campus-virtual-reconnect' }))
    const { resumeAttempts, ended } = await tab()
    resumeAttempts()
    await wait(10 * SECOND)
    expect(ended).toEqual([{ ...QUIZ, how: 'reconnect', unsent: [] }])
    server.api.finish = finish
    await wait(15 * SECOND)
    expect(server.text(1)).toBe('kept')
    expect(ended).toHaveLength(2)
  })

  it('does nothing any more for a student who signed out while it looked', async () => {
    server = new QuizServer(at(10 * MINUTE))
    await closedWith('kept')
    const { resumeAttempts, stopAttempts, clearRunningQuiz, runningQuizzes } = await tab()
    server.slow.readPage = [0, 2 * SECOND]
    resumeAttempts()
    await wait(SECOND)
    stopAttempts()
    clearRunningQuiz(QUIZ.cmid)
    server.calls.length = 0
    await wait(MINUTE)
    expect(server.calls).toEqual([])
    expect(runningQuizzes()).toEqual([])
  })
})

describe('two tabs', () => {
  it('the one that opens the attempt goes on with it, and only that one hands it in', async () => {
    server = new QuizServer(at(MINUTE))
    const one = await tab()
    const first = one.takeAttempt(QUIZ, server.page())
    await wait(SECOND)
    const two = await tab()
    const second = two.takeAttempt(QUIZ, server.page())
    await wait(SECOND)
    expect(first.snapshot().takenOver).toBe(true)
    await wait(55 * SECOND)
    second.setDraft(1, text('in the second'))
    await wait(20 * SECOND)
    expect(server.calls.filter((call) => call === 'finish')).toHaveLength(1)
    expect([server.state, server.text(1)]).toEqual(['finished', 'in the second'])
  })

  it('the other one goes on when that tab is closed', async () => {
    server = new QuizServer(at(MINUTE))
    const one = await tab()
    one.takeAttempt(QUIZ, server.page())
    await wait(SECOND)
    const two = await tab()
    two.resumeAttempts()
    await wait(SECOND)
    expect(two.sessionOf(QUIZ.cmid)).toBeNull()
    locks.next(LOCK)
    await wait(SECOND)
    expect(two.sessionOf(QUIZ.cmid)?.isRunning).toBe(true)
  })
})

it('keeps several running quizzes, the first to end at the head', async () => {
  const { setRunningQuiz, clearRunningQuiz, runningQuizzes } = await tab()
  const quiz = (cmid: number, minutes: number | null) => ({
    cmid,
    attemptId: cmid,
    name: `Quiz ${cmid}`,
    endsAt: minutes === null ? null : at(minutes * MINUTE),
    offset: 0,
    timed: true,
    grace: false,
  })
  for (const one of [quiz(1, null), quiz(2, 30), quiz(3, 5)]) setRunningQuiz(one)
  expect(runningQuizzes().map(({ cmid }) => cmid)).toEqual([3, 2, 1])
  clearRunningQuiz(3)
  expect(runningQuizzes().map(({ cmid }) => cmid)).toEqual([2, 1])
})

it('offers no way back two minutes after the end, but keeps the attempt to be handed in', async () => {
  const { setRunningQuiz, runningQuizzes, useRunningQuiz } = await tab()
  setRunningQuiz({
    ...QUIZ,
    attemptId: 7,
    endsAt: at(-MINUTE),
    offset: 0,
    timed: true,
    grace: false,
  })
  const root = createRoot(document.createElement('div'))
  let offered: unknown
  const Chip = () => {
    offered = useRunningQuiz()
    return null
  }
  await act(async () => root.render(createElement(Chip)))
  expect(offered).toMatchObject(QUIZ)
  await act(async () => void (await wait(MINUTE + SECOND)))
  expect(offered).toBeNull()
  expect(runningQuizzes()).toHaveLength(1)
})
