import { onlineManager } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { QuizServer } from '../../test/quizServer'
import { AttemptSession } from './session'

/**
 * Whole attempts of a minute and a half, played at random: typing, page changes, Next, flags, files, and
 * Submit in the last seconds, with calls that take their time, get lost or fail, a computer that sleeps, a
 * teacher who gives more time, and a phone that answers, moves on, submits or hands in too. Whatever
 * happens, no answer or file may be lost without a word, and the attempt must be handed in.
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
  sleeps?: boolean
  /** The teacher gives a minute more around the end. */
  more?: boolean
}

/** Plays one attempt; what went wrong with it, and what was done. */
async function play(number: number, { slow, fails, phone, sleeps, more }: Play) {
  const random = numbers(number)
  const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)]
  localStorage.clear()
  onlineManager.setOnline(true)
  const rule = pick(['autosubmit', 'grace', 'abandon'] as const)
  const sequential = random() < 0.35
  const server = new QuizServer(Date.now() + TIME, rule, sequential)
  server.closes = random() < 0.3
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
  /** The pages whose Next was pressed. */
  const pressed: number[] = []
  const wrong: string[] = []
  let time = TIME
  /** No connection from just before the end until more than a minute after it. */
  const cutOff = !!fails && random() < 0.15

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
      // The question whether to go on stands there for a while.
      const from = session.snapshot().page
      pressed.push(from)
      note(`Next from ${from}`)
      const press = () => void session.moveOn(from).catch(failed('Next'))
      return void setTimeout(press, random() < 0.5 ? 0 : random() * 6 * SECOND)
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
  /** What the phone does once, near the end: it submits, or it hands in an answer of its last seconds. */
  let phoneEnds = phone && !more ? pick(['submits', 'hands in', 'nothing'] as const) : 'nothing'
  const phoneAtTheEnd = () => {
    if (phoneEnds === 'submits') {
      if (server.state === 'inProgress') server.state = 'finished'
      note('the phone submits')
    } else if (!sequential) {
      const slot = pick([1, 2, 3])
      const value = `p${++count}`
      const typedAt = Date.now()
      given.set(slot, null)
      byPhone.set(slot, value)
      note(`the phone answers ${value} to ${slot}, not sent yet`)
      setTimeout(
        () => {
          note(`the phone hands in ${value}`)
          const wasFirst = server.finishes.length === 0
          if (!wasFirst && server.finishes[0] === 0 && submitted === 'no')
            wrong.push('it was handed in with nothing before the phone could')
          const isIn = !server.phoneHandsIn(slot, value, typedAt).leftOut.includes(slot)
          // The browser had something to send, or the student submitted there: the phone says it.
          if (!isIn && given.get(slot) === null) given.delete(slot)
        },
        TIME + random() * SECOND - now(),
      )
    }
    phoneEnds = 'nothing'
  }
  const giveMore = () => {
    more = false
    if (server.state !== 'inProgress') return
    server.endsAt! += 60 * SECOND
    time += 60 * SECOND
    note('more time')
  }

  while (now() < time + 10 * SECOND) {
    delay()
    if (cutOff && now() > time - 6 * SECOND) onlineManager.setOnline(false)
    if (phoneEnds !== 'nothing' && now() > TIME - 5 * SECOND) phoneAtTheEnd()
    if (more && now() > TIME - 9 * SECOND && random() < 0.3) giveMore()
    const { attempt, timeUp, pageSlots, page, moving, uploading } = session.snapshot()
    const open = attempt.state === 'inProgress' && timeUp === null && submitted !== 'pressed'
    const slot = pageSlots.get(page)?.[0] ?? 1
    const what = random()
    if (fails && what > 0.88) fail()
    else if (sleeps && what > 0.93) {
      vi.setSystemTime(Date.now() + random() * 25 * SECOND)
      note('slept')
    } else if (phone && sequential && what > 0.95 && server.state === 'inProgress') {
      if (server.currentPage < 2 && now() < TIME - 9 * SECOND) server.currentPage++
      note(`the phone is on page ${server.currentPage}`)
    } else if (phone && what > 0.82 && open && !sequential && now() < TIME - 10 * SECOND)
      phoneAnswers()
    else if (!open || (moving && random() < 0.8)) note('waits')
    else if (what < 0.5) type(slot)
    else if (what < 0.66) turn()
    else if (what < 0.7) void session.flag(slot, true)
    else if (what < 0.75 && !uploading.has(slot)) attach(slot)
    else if (what > 0.79 && now() > time - 10 * SECOND && uploading.size === 0) submit()
    await wait(random() * (now() > time - 12 * SECOND ? 700 : 5000))
  }
  if (cutOff) await wait(65 * SECOND)
  onlineManager.setOnline(true)
  await wait(150 * SECOND)
  stop(false)

  const { unsent, aside, result, timeUp, changedElsewhere } = session.snapshot()
  for (const [slot, value] of given) {
    if (value === null) {
      if (server.text(slot) !== byPhone.get(slot))
        wrong.push(`the phone's answer to ${slot} is gone`)
      continue
    }
    const isThere = server.text(slot) === value
    const isSaid = unsent.get(slot)?.draft?.text === value
    if (!isThere && !isSaid) wrong.push(`${value} is lost without a word`)
    if (!isThere && !fails && !sequential && !phone) wrong.push(`${value} didn't get in`)
    // The API names a question for its answer or its files: with a file out, both may be.
    const fileIsOut = files.has(slot) && !server.files(slot).includes(files.get(slot)!)
    if (isThere && isSaid && !fileIsOut) wrong.push(`${value} is called missing`)
  }
  for (const [slot, name] of files)
    if (!server.files(slot).includes(name) && !unsent.get(slot)?.files.includes(name))
      wrong.push(`${name} is lost without a word`)
  if (!phone && (changedElsewhere || aside.size > 0)) wrong.push('nobody else changed anything')
  if (server.left.some((page) => !pressed.includes(page))) wrong.push('a page was left unasked')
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
  ['when the computer sleeps', { slow: 600, sleeps: true }],
  ['with more time from the teacher', { slow: 600, more: true }],
  ['with all of it', { slow: 1500, fails: true, phone: true, sleeps: true, more: true }],
])('loses nothing without a word %s', { timeout: 60_000 + RUNS * 50 }, async (_, how) => {
  vi.useFakeTimers({ now: Date.parse('2026-12-15T10:00:00Z') })
  for (let number = 1; number <= RUNS; number++) expect(await play(number, how)).toEqual([])
})
