import { onlineManager } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { QuizServer } from '../../test/quizServer'
import { AttemptSession } from './session'

/**
 * Whole attempts of a minute and a half, played at random: typing, page changes, Next, flags, files, and
 * Submit in the last seconds, with calls that take their time, get lost or fail, and a phone that answers
 * too. Whatever happens, no answer or file may be lost without a word, and the attempt must be handed in.
 * Always the same attempts; `VITE_RUNS=2000 bunx vitest run random` plays more, and a failure names its number.
 */
const RUNS = Number(import.meta.env.VITE_RUNS ?? 120)
const SECOND = 1000
const TIME = 90 * SECOND

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const text = (value: string) => ({ text: value, unit: null })

/** The same numbers for the same attempt. */
function numbers(of: number) {
  let seed = of * 7919
  return () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
}

interface Play {
  /** Up to this long for each way of a call. */
  slow: number
  fails?: boolean
  phone?: boolean
}

/** Plays one attempt; what went wrong with it, and what was done. */
async function play(number: number, { slow, fails, phone }: Play) {
  const random = numbers(number)
  const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)]
  localStorage.clear()
  onlineManager.setOnline(true)
  const rule = pick(['autosubmit', 'grace', 'abandon'] as const)
  const sequential = random() < 0.35
  const server = new QuizServer(Date.now() + TIME, rule, sequential)
  const session = new AttemptSession(server.page(), server.api)
  const stop = session.start()
  const began = Date.now()
  const now = () => Date.now() - began
  const log: string[] = [`${rule}${sequential ? ', sequential' : ''}`]
  const note = (what: string) => void log.push(`${(now() / SECOND).toFixed(1)} ${what}`)
  const failed = (what: string) => (error: Error) => note(`${what} failed: ${error.message}`)

  /** What the student gave last, by question; null once the phone answered after it. */
  const given = new Map<number, string | null>()
  const byPhone = new Map<number, string>()
  const files = new Map<number, string>()
  let submitted = 'no'
  let count = 0

  const delay = () => {
    const calls = ['readPage', 'summary', 'save', 'next', 'flag', 'finish', 'quiz'] as const
    for (const call of calls) server.slow[call] = [1 + random() * slow, 1 + random() * slow]
    server.slow.attach = [1 + random() * 20 * SECOND, 1 + random() * slow]
  }
  const type = (slot: number) => {
    const value = `v${++count}`
    session.setDraft(slot, text(value))
    given.set(slot, value)
    note(`types ${value} in ${slot}`)
  }
  const turn = () => {
    if (sequential) {
      if (random() > 0.4) return
      note('Next')
      return void session.moveOn().catch(failed('Next'))
    }
    const page = pick([0, 1, 2])
    note(`opens page ${page}`)
    void session.goTo(page).then(session.summary).catch(failed('opening'))
  }
  const attach = (slot: number) => {
    const name = `f${++count}`
    files.set(slot, name)
    note(`adds ${name} to ${slot}`)
    void session.attach(slot, [], [new File(['x'], name)]).catch((error: Error) => {
      failed(name)(error)
      // Said at once, unless the end came before it.
      if (!error.message.includes('ending')) files.delete(slot)
    })
  }
  const submit = () => {
    submitted = 'pressed'
    note('submits')
    void session.submit().then(
      (done) => {
        submitted = done ? 'yes' : 'no'
      },
      (error: Error) => {
        submitted = 'no'
        failed('submitting')(error)
      },
    )
  }
  const faulty = new Map<string, number>()
  const fail = () => {
    if (random() < 0.4) {
      onlineManager.setOnline(!onlineManager.isOnline())
      return note(onlineManager.isOnline() ? 'online' : 'offline')
    }
    const call = pick(['save', 'readPage', 'next', 'finish', 'attach'] as const)
    // One at a time of each: the connection does come back.
    if ((faulty.get(call) ?? -1) >= server.calls.length) return
    faulty.set(call, server.calls.length)
    const how = pick(['gateway', 'lost', 'written'] as const)
    server.fault(call, how)
    note(`the next ${call} goes wrong: ${how}`)
  }
  const phoneAnswers = () => {
    const slot = pick([1, 2, 3])
    const value = `p${++count}`
    server.elsewhere(slot, value)
    byPhone.set(slot, value)
    given.set(slot, null)
    note(`the phone answers ${value} to ${slot}`)
  }

  while (now() < TIME + 10 * SECOND) {
    delay()
    const { attempt, timeUp, pageSlots, page, moving, uploading } = session.snapshot()
    const open = attempt.state === 'inProgress' && timeUp === null && submitted !== 'pressed'
    const slot = pageSlots.get(page)?.[0] ?? 1
    const what = random()
    if (fails && what > 0.88) fail()
    else if (phone && what > 0.82 && open && !sequential && now() < TIME - 10 * SECOND)
      phoneAnswers()
    else if (!open || (moving && random() < 0.8)) note('waits')
    else if (what < 0.5) type(slot)
    else if (what < 0.66) turn()
    else if (what < 0.7) void session.flag(slot, true)
    else if (what < 0.75 && !uploading.has(slot)) attach(slot)
    else if (what > 0.79 && now() > TIME - 10 * SECOND && uploading.size === 0) submit()
    await wait(random() * (now() > TIME - 12 * SECOND ? 700 : 5000))
  }
  onlineManager.setOnline(true)
  await wait(150 * SECOND)
  stop(false)

  const { unsent, aside, result, timeUp, changedElsewhere } = session.snapshot()
  const wrong: string[] = []
  for (const [slot, value] of given) {
    if (value === null) {
      if (server.text(slot) !== byPhone.get(slot))
        wrong.push(`the phone's answer to ${slot} is gone`)
      continue
    }
    const isThere = server.text(slot) === value
    const isSaid = unsent.get(slot)?.draft?.text === value
    if (!isThere && !isSaid) wrong.push(`${value} is lost without a word`)
    if (!isThere && !fails && !sequential) wrong.push(`${value} didn't get in`)
    if (isThere && isSaid) wrong.push(`${value} is called missing`)
  }
  for (const [slot, name] of files)
    if (!server.files(slot).includes(name) && !unsent.get(slot)?.files.includes(name))
      wrong.push(`${name} is lost without a word`)
  if (!phone && (changedElsewhere || aside.size > 0)) wrong.push('nobody else changed anything')
  if (server.state === 'inProgress') wrong.push('it was never handed in')
  if (server.state === 'overdue' && submitted !== 'no') wrong.push("it wasn't submitted")
  if (server.state === 'abandoned' && !fails) wrong.push("it didn't count")
  if (rule !== 'grace' && !result && timeUp !== 'abandon') wrong.push('how it ended is not said')
  return wrong.length > 0 ? [`attempt ${number}`, ...wrong, ...log] : []
}

afterEach(() => void vi.useRealTimers())

it.each<[string, Play]>([
  ['on a good connection', { slow: 600 }],
  ['on a slow one', { slow: 3000 }],
  ['when things go wrong', { slow: 600, fails: true }],
  ['when things go wrong slowly', { slow: 3000, fails: true }],
  ['with the phone at hand', { slow: 600, phone: true }],
  ['with all of it', { slow: 1500, fails: true, phone: true }],
])('loses nothing without a word %s', { timeout: 60_000 + RUNS * 50 }, async (_, how) => {
  vi.useFakeTimers({ now: Date.parse('2026-12-15T10:00:00Z') })
  for (let number = 1; number <= RUNS; number++) expect(await play(number, how)).toEqual([])
})
