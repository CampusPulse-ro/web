import { onlineManager } from '@tanstack/react-query'
import { fateOf, LOOK_AFTER } from '../../api/once'
import {
  quizProblemOf,
  type CvQuizAnswer,
  type CvQuizAttemptInfo,
  type CvQuizFinish,
  type CvQuizPage,
  type CvQuizQuestion,
  type CvQuizUpdate,
} from '../../api/useCvQuizzes'
import { answerOf, type Draft } from './answers'
import {
  ASK_UNTIL_MS,
  CLOSING_MS,
  ClosingError,
  endSaidBy,
  isChanged,
  isHopeless,
  isRefused,
  isUnfit,
  isUntakeable,
  leftOutOf,
  offsetAfter,
  othersFirst,
  refusalOf,
  saysHandIn,
  saysOver,
  TAKES_FOR_MS,
  through,
  type AttemptApi,
} from './attemptApi'
import { handIn, inThisBrowser, letOthersGo, type HandingIn } from './handIn'
import {
  absorb,
  answerFor,
  keeper,
  readKept,
  sameAnswer,
  wentWithNext,
  type Answers,
  type Waiting,
} from './waiting'

export type SaveState =
  | { kind: 'saved'; at: number | null }
  | { kind: 'saving' }
  | { kind: 'offline' }
  | { kind: 'failed' }

/** An essay's files are in, but the question couldn't be read again: the list on screen isn't the one that
 * is there. */
export class UnseenFilesError extends Error {
  /** It is now: the student looks at it before they change it. */
  readonly isShown: boolean
  constructor(isShown: boolean) {
    super('The files are in, but were not shown')
    this.isShown = isShown
  }
}

/** How the attempt's time ran out: about to be handed in, once other devices had their turn (`soon`), being
 * handed in, or what that waits for (`HandingIn`; `sending`: the student submitted it in the last seconds),
 * handed in, its grace period (only the student submits then),
 * that one's end (Submit is still taken for a moment, then Campus Virtual is asked how it ended), or over
 * without a submission, by Campus Virtual's own word. */
export type TimeUp =
  HandingIn | 'soon' | 'sending' | 'auto' | 'grace' | 'graceEnds' | 'asking' | 'abandon'

/** What Campus Virtual may not have of a question, now that it takes no more: the student's own. */
export interface Unsent {
  /** Null: only files are missing. */
  draft: Draft | null
  /** The files that weren't uploaded in time. */
  files: string[]
}

/** The attempt as it is now: what its view shows. */
export interface AttemptState extends Answers {
  attempt: CvQuizAttemptInfo
  page: number
  nextPage: number | null
  pageSlots: Map<number, number[]>
  /** The server's clock against this device's. */
  offset: number
  save: SaveState
  timeUp: TimeUp | null
  /** Something was answered somewhere else since; the newer answers show. */
  changedElsewhere: boolean
  /** How it ended, wherever it was handed in. */
  result: CvQuizFinish | null
  /** By slot. */
  unsent: Map<number, Unsent>
  /** The files on their way, by slot (none: files that are being removed). */
  uploading: Map<number, string[]>
  /** Files that the end came before, by slot, though the attempt then got more time: to be added again. */
  again: Map<number, string[]>
  /** Next is on its way: the page's answers have gone, and nothing on it changes any more. */
  moving: boolean
  /** Another tab goes on with the attempt: this one sends nothing any more. */
  takenOver: boolean
}

/** Saves this long after the last change (§6.4 "Autosave"), and every minute while something waits. */
const SAVE_AFTER_MS = 3000
const SAVE_EVERY_MS = 60_000
/** The last save before the end: with time enough to come back before nothing is asked for any more. */
const LAST_SAVE_MS = 10_000
/** At the end, a save on its way is waited for this long, and files on theirs. */
const LAST_SAVE_WAIT_MS = 4000
const LAST_FILES_WAIT_MS = 8000
/** With this much left after its time ran out, the attempt got more time. */
const EXTENDED_MS = 6000
/** A page just shown isn't left yet: the press was meant for the one before. */
const SETTLE_MS = 500
/** Longer than a timer can wait (24 days): the next read sets it. */
const LONGEST_TIMER_MS = 2_000_000_000
/** The device's clock and its timers this far apart: it slept, or its clock was changed. */
const DRIFT_MS = 1500
/** How often that is looked at: a computer that wakes says nothing to a page that stayed on screen. */
const WATCH_EVERY_MS = 5000
/** The server's time isn't asked for more often than this. */
const ASK_AGAIN_MS = 15_000
/** How often Campus Virtual is asked how an attempt ended whose grace period ran out: every few seconds at
 * first, then once a minute. */
const ASK_EVERY_MS = 10_000
const ASK_LATER_MS = 60_000

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const isEnded = ({ state }: CvQuizAttemptInfo) => state === 'finished' || state === 'abandoned'
const slotsOf = (questions: CvQuizQuestion[]) => questions.map((question) => question.slot)
const filesOf = (question: CvQuizQuestion) => question.input?.essay?.files ?? []
const draftsOf = (batch: Map<number, Waiting>) =>
  new Map([...batch].map(([slot, { draft }]) => [slot, draft]))
const sameNames = (files: { name: string }[], names: string[]) =>
  JSON.stringify(files.map(({ name }) => name).sort()) === JSON.stringify([...names].sort())

/**
 * An attempt in progress (UX spec 06 §6.4): its pages as read, what the student has put in each
 * question (drafts), and the autosave that sends them: 3 s after the last change, on a page change,
 * when the window is hidden, every 60 s while anything waits, and a last time before the end;
 * offline, kept on the device and sent when back. Where the API says that a question was answered later
 * somewhere else, that answer is shown instead. Writes go one after the other. The server's clock times
 * the attempt, never the device's.
 */
export class AttemptSession {
  private state: AttemptState
  private readonly listeners = new Set<() => void>()
  private readonly keep: ReturnType<typeof keeper>
  private last: Promise<unknown> = Promise.resolve()
  private offset: number
  /** Both of the device's clocks when the server's was last heard: the one that shows the time, which can
   * be changed, and the one that only runs, which may stand still while it sleeps. */
  private heardAt = { time: Date.now(), steady: performance.now() }
  /** When the server's was last asked for because of them, by the second one. */
  private askedAt = -Infinity
  /** The attempt being handed in at its end. */
  private ending: Promise<void> | null = null
  /** Ends the wait for other devices. */
  private hurry = new AbortController()
  /** Asking how the attempt ended, its grace period being over. */
  private asking = false
  /** Essays whose files are in, but couldn't be read again: what is on screen isn't what is there. */
  private readonly unseen = new Set<number>()
  /** Submitted by the student, with both confirmations: should the end come first, it goes out as that. */
  private confirmed = false
  /** Another tab goes on with it, or the student signed out: nothing goes out from here any more. */
  private dropped = false
  private movedAt = -Infinity
  /** How many questions were found answered elsewhere so far. */
  private elsewhere = 0
  /** How often questions were read so far. */
  private reads = 0
  private stops: (() => void)[] = []
  private saveTimer = 0
  private endTimers: number[] = []
  /** When the last of those timers is due, by the clock that only runs. */
  private dueAt = Infinity
  /** The uploads under way, by slot: whether they got in. */
  private readonly uploads = new Map<number, Promise<boolean>>()
  private uploading = new AbortController()
  /** The files the end came before, by slot: not in, or on the server and going in with the finish. */
  private readonly cut = new Map<number, string[]>()
  private readonly arrivedLate = new Map<number, string[]>()
  /** When the last answer was given (`Waiting.typedAt`). */
  private givenAt: string

  private readonly api: AttemptApi
  /** For the end itself, which alone may ask then: the finish, and what comes after it. */
  private readonly atEnd: AttemptApi

  constructor(start: CvQuizPage, api: AttemptApi) {
    this.atEnd = through(api, (call) => this.timed(call))
    this.api = through(this.atEnd, (call) => this.unlessClosing(call))
    const { attempt } = start
    this.offset = offsetAfter(-Infinity, attempt.serverTime)
    this.keep = keeper(attempt.id)
    const { answers, elsewhere } = absorb(
      { questions: new Map(), drafts: new Map(), ...readKept(attempt.id) },
      start.questions,
    )
    this.givenAt = [...answers.waiting.values()]
      .map(({ typedAt }) => typedAt ?? '')
      .reduce((a, b) => (a > b ? a : b), '')
    this.state = {
      ...answers,
      attempt,
      page: start.page,
      nextPage: start.nextPage,
      pageSlots: new Map([[start.page, slotsOf(start.questions)]]),
      offset: this.offset,
      save: { kind: 'saved', at: null },
      timeUp: null,
      changedElsewhere: elsewhere.length > 0,
      result: null,
      unsent: new Map(),
      uploading: new Map(),
      again: new Map(),
      moving: false,
      takenOver: false,
    }
    this.keep(this.state)
  }

  get id() {
    return this.state.attempt.id
  }

  /** Not handed in and not over yet (its grace period counts). */
  get isRunning() {
    const { attempt, result, timeUp } = this.state
    return result === null && timeUp !== 'abandon' && !isEnded(attempt)
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  snapshot = () => this.state

  private set(next: Partial<AttemptState>) {
    this.state = { ...this.state, ...next }
    // Kept on the device, so a closed tab or a lost connection doesn't lose it.
    if ((next.waiting || next.aside) && !this.state.takenOver) this.keep(this.state)
    if (next.attempt) this.watchClock()
    for (const listener of this.listeners) listener()
  }

  /** Watches the clock, the window and the connection, until the returned function stops it; `send`:
   * what waits still goes out (not when another tab goes on with the attempt). */
  start(): (send: boolean) => void {
    const look = () => {
      this.flushWaiting()
      this.checkClock()
    }
    const every = window.setInterval(() => this.flushWaiting(), SAVE_EVERY_MS)
    const watch = window.setInterval(() => this.checkClock(), WATCH_EVERY_MS)
    document.addEventListener('visibilitychange', look)
    this.stops = [
      () => window.clearInterval(every),
      () => window.clearInterval(watch),
      () => document.removeEventListener('visibilitychange', look),
      onlineManager.subscribe((online) => {
        if (online) look()
      }),
    ]
    this.watchClock()
    this.flushWaiting()
    return (send) => {
      for (const stop of this.stops) stop()
      this.stops = []
      window.clearTimeout(this.saveTimer)
      this.clearEnd()
      if (send) this.flushWaiting()
      else this.dropped = true
    }
  }

  /** Another tab goes on with it: the view says so, and nothing is sent or kept from here. */
  takenOver() {
    window.clearTimeout(this.saveTimer)
    this.set({ takenOver: true })
  }

  private flushWaiting() {
    if (this.state.waiting.size > 0) void this.flush()
  }

  /** One write at a time, in order. */
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.last.then(job, job)
    this.last = run.catch(() => undefined)
    return run
  }

  private serverNow = () => new Date(Date.now() + this.offset).toISOString()

  /* ── The clock, and the calls ───────────────────────────────────────────────────────────── */

  /** A call whose answer sets the clock. */
  private async timed(call: () => Promise<unknown>) {
    const askedAt = Date.now()
    const answer = await call()
    const attempt = (answer as { attempt?: CvQuizAttemptInfo } | null)?.attempt
    if (attempt) this.heard(attempt.serverTime, askedAt)
    return answer
  }

  private heard(serverTime: string, askedAt?: number) {
    this.offset = offsetAfter(this.offset, serverTime, askedAt)
    this.heardAt = { time: Date.now(), steady: performance.now() }
  }

  /** How much further the time has gone here than the clock that only runs, since the server's was heard. */
  private drift = () => Date.now() - this.heardAt.time - (performance.now() - this.heardAt.steady)

  /**
   * Every call but the end's own comes through here, so that nothing else asks for the attempt in its
   * last seconds (`CLOSING_MS`), whatever began before them or waited in the queue.
   */
  private async unlessClosing(call: () => Promise<unknown>) {
    if (this.dropped || (await this.isClosing())) throw new ClosingError()
    try {
      return await call()
    } catch (error) {
      // Submitted on another device, or its time ran out there: how it ended shows.
      if (saysOver(error)) await this.isOver().catch(() => false)
      if (saysHandIn(error)) this.closeBy(endSaidBy(error))
      throw error
    }
  }

  /** The API says that it's time to hand in: on its clock the end is at most `CLOSING_MS` away. */
  private closeBy(endsAt: string | null) {
    if (!endsAt) return
    const now = new Date(Date.parse(endsAt) - CLOSING_MS).toISOString()
    this.heard(now)
    const { attempt } = this.state
    const end = attempt.state === 'overdue' ? { graceEndsAt: endsAt } : { endsAt }
    this.set({ attempt: { ...attempt, ...end }, offset: this.offset })
  }

  /** What is left until `end`, on the server's clock. Of the device's own two the one that has gone further
   * counts, until the server's is heard again: an end comes too early rather than too late. */
  private until = (end: string) =>
    Date.parse(end) - this.offset - Date.now() + Math.min(0, this.drift())

  /** What is left of the attempt's time; null when it doesn't end, or did. */
  private left(): number | null {
    const { attempt } = this.state
    return attempt.state === 'inProgress' && attempt.endsAt ? this.until(attempt.endsAt) : null
  }

  /** The same of its grace period. */
  private graceLeft(): number | null {
    const { attempt } = this.state
    return attempt.state === 'overdue' && attempt.graceEndsAt
      ? this.until(attempt.graceEndsAt)
      : null
  }

  /** Whether only the end's own calls may go any more. Was the clock here changed, the server's says so:
   * it is asked also when nothing else may, because at the end the API answers no read. */
  private async isClosing(): Promise<boolean> {
    if (this.isEnding() && !this.ending && Math.abs(this.drift()) >= DRIFT_MS) await this.askTime()
    return this.isEnding()
  }

  private async askTime() {
    this.askedAt = performance.now()
    try {
      // Only the time: the student may be typing in what it shows, and the answer can be slow.
      const { attempt } = await this.atEnd.readPage()
      this.take(attempt, [])
    } catch (error) {
      if (saysHandIn(error)) this.closeBy(endSaidBy(error))
    }
  }

  /** The timers for the end wait in real time. After a sleep, or when the clock was changed, they are due
   * at the wrong moment. */
  private checkClock() {
    const canAsk = onlineManager.isOnline() && performance.now() - this.askedAt >= ASK_AGAIN_MS
    if (Math.abs(this.drift()) >= DRIFT_MS && canAsk)
      void this.askTime().then(() => this.watchClock())
    const left = this.left() ?? this.graceLeft()
    if (left !== null && Math.abs(performance.now() + left - this.dueAt) >= DRIFT_MS)
      this.watchClock()
  }

  private isEnding = () => this.ending !== null || (this.left() ?? Infinity) <= CLOSING_MS

  private clearEnd() {
    for (const timer of this.endTimers) window.clearTimeout(timer)
    this.endTimers = []
    this.dueAt = Infinity
  }

  private watchClock() {
    this.clearEnd()
    this.giveBackFiles()
    const inGrace = this.graceLeft()
    const left = inGrace ?? this.left()
    if (this.stops.length === 0 || left === null || left > LONGEST_TIMER_MS) return
    this.dueAt = performance.now() + left
    const at = (ms: number, work: () => void) =>
      this.endTimers.push(window.setTimeout(work, Math.max(0, left - ms)))
    if (inGrace !== null) {
      at(0, () => void this.graceOver())
      return
    }
    if (left > LAST_SAVE_MS) at(LAST_SAVE_MS, () => this.flushWaiting())
    at(0, () => void this.outOfTime())
  }

  /* ── Reading ────────────────────────────────────────────────────────────────────────────── */

  /** Questions as just read. `refused`: this browser's answers to the ones that were answered later
   * somewhere else, by the API's word; the ones where that shows now come back, and are said. */
  private take(
    info: CvQuizAttemptInfo,
    read: CvQuizQuestion[],
    more: Partial<AttemptState> = {},
    refused = new Map<number, Draft>(),
  ) {
    // A read that was on its way when the attempt ended doesn't bring it back.
    if (isEnded(this.state.attempt)) return []
    const { answers, elsewhere } = absorb(this.state, read, refused)
    this.reads++
    this.elsewhere += elsewhere.length
    this.heard(info.serverTime)
    for (const { slot } of read) this.unseen.delete(slot)
    const graceBegan = info.state === 'overdue' && this.state.attempt.state === 'inProgress'
    this.set({
      ...answers,
      // Once a quiz has closed, Moodle doesn't say any more what becomes of a late attempt.
      attempt: { ...info, overdue: info.overdue ?? this.state.attempt.overdue },
      offset: this.offset,
      ...(elsewhere.length > 0 ? { changedElsewhere: true } : {}),
      ...more,
    })
    // While the end is on its way from here, its answer says what isn't in.
    if (graceBegan && !this.ending) this.takesNoMore()
    return elsewhere
  }

  private withPage = (read: CvQuizPage) =>
    new Map(this.state.pageSlots).set(read.page, slotsOf(read.questions))

  /** Shows a page just read. */
  show(read: CvQuizPage) {
    // A tap meant for the page before it doesn't leave this one, unseen (`moveOn`).
    if (read.page !== this.state.page) this.movedAt = performance.now()
    this.take(read.attempt, read.questions, {
      page: read.page,
      nextPage: read.nextPage,
      pageSlots: this.withPage(read),
    })
  }

  /** Reads the pages these questions are on (any page, not only the one on screen). */
  private async readAgain(slots: number[], refused?: Map<number, Draft>) {
    const { questions, page } = this.state
    const elsewhere: number[] = []
    for (const target of new Set(slots.map((slot) => questions.get(slot)?.page ?? page))) {
      const read = await this.api.readPage(target)
      const pageSlots = this.withPage(read)
      elsewhere.push(...this.take(read.attempt, read.questions, { pageSlots }, refused))
    }
    return elsewhere
  }

  /** Refused because questions were answered later somewhere else: those answers show, and this
   * browser's go aside. The rest can go again. */
  private settleChanged(error: unknown, sent: Map<number, Draft>) {
    const slots = quizProblemOf(error)?.slots ?? []
    return this.readAgain(slots, new Map([...sent].filter(([slot]) => slots.includes(slot))))
  }

  /** Reads the pages of kept answers that weren't read yet: an answer is sent only against its question. */
  private async readKeptPages() {
    const unread = () =>
      [...this.state.waiting.keys()].filter((slot) => !this.state.questions.has(slot))
    if (unread().length === 0) return
    const { questions } = await this.api.summary()
    const pageOf = new Map(questions.map((question) => [question.slot, question.page]))
    // A sequential quiz takes only the current page's answers.
    const { sequential, currentPage } = this.state.attempt
    this.leaveBehind(
      unread().filter(
        (slot) => !pageOf.has(slot) || (sequential && pageOf.get(slot) !== currentPage),
      ),
    )
    for (const page of new Set(unread().map((slot) => pageOf.get(slot)!))) {
      const read = await this.api.readPage(page)
      this.take(read.attempt, read.questions, { pageSlots: this.withPage(read) })
    }
  }

  /** The attempt is past these questions' page, and there is no way back. Answers that didn't go with it
   * can't go any more: the student is told, and still sees them. */
  private leaveBehind(slots: number[]) {
    if (slots.length === 0) return
    const { waiting, questions, unsent } = this.state
    const missing = new Map(unsent)
    for (const slot of slots) {
      const mine = waiting.get(slot)
      if (mine && !wentWithNext(questions.get(slot), mine))
        missing.set(slot, { draft: mine.draft, files: [] })
    }
    this.drop(slots)
    this.set({ unsent: missing })
  }

  /** These questions have nothing left to send. */
  private drop(slots: number[]) {
    const { waiting, aside } = this.state
    if (!slots.some((slot) => waiting.has(slot) || aside.has(slot))) return
    const left = <T>(from: Map<number, T>) =>
      new Map([...from].filter(([slot]) => !slots.includes(slot)))
    this.set({ waiting: left(waiting), aside: left(aside) })
  }

  /** These answers are in: nothing is left to send, unless something else was typed since. */
  private arrived(sent: Map<number, Draft>) {
    const { waiting } = this.state
    const typedSince = (slot: number) =>
      (waiting.get(slot)?.draft ?? sent.get(slot)) !== sent.get(slot)
    this.drop([...sent.keys()].filter((slot) => !typedSince(slot)))
  }

  /** The questions as a write of ours left them. What was typed since `sent` went goes on waiting, on
   * top of it. */
  private written(update: CvQuizUpdate, sent: Map<number, Draft>) {
    this.arrived(sent)
    this.mark(sent, () => ({ unheard: undefined, next: undefined }))
    this.take(update.attempt, update.questions)
  }

  /* ── Saving ─────────────────────────────────────────────────────────────────────────────── */

  setDraft = (slot: number, draft: Draft) => {
    const { drafts, waiting } = this.state
    // Never before the last one, also when the device's clock was set back meanwhile.
    const now = this.serverNow()
    this.givenAt = now > this.givenAt ? now : this.givenAt
    const mine = { ...waiting.get(slot), draft, typedAt: this.givenAt, refused: undefined }
    this.set({
      drafts: new Map(drafts).set(slot, draft),
      waiting: new Map(waiting).set(slot, mine),
    })
    window.clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => void this.flush(), SAVE_AFTER_MS)
  }

  /** Puts the answer this browser had back, over the newer one from elsewhere. */
  takeBack = (slot: number) => {
    const mine = this.state.aside.get(slot)
    if (!mine) return
    this.dropAside(slot)
    this.setDraft(slot, mine)
  }

  dropAside = (slot: number) => {
    const aside = new Map(this.state.aside)
    aside.delete(slot)
    this.set({ aside })
  }

  dismissChanged = () => this.set({ changedElsewhere: false })

  /** What can go out now: not refused as it is, and with its question read. */
  private sendable = () =>
    new Map(
      [...this.state.waiting].filter(
        ([slot, { refused }]) => !refused && this.state.questions.has(slot),
      ),
    )

  /** Changes what is known of the answers that wait to these questions. */
  private mark(
    answers: Map<number, Draft>,
    change: (slot: number, draft: Draft) => Partial<Waiting>,
  ) {
    const waiting = new Map(this.state.waiting)
    for (const [slot, draft] of answers) {
      const mine = waiting.get(slot)
      if (mine) waiting.set(slot, { ...mine, ...change(slot, draft) })
    }
    this.set({ waiting })
  }

  /** Answers go out by `send`, with a sequential quiz's Next or without: until its word comes back,
   * they may be there. */
  private async noting<T>(answers: Map<number, Draft>, send: () => Promise<T>, withNext = false) {
    const before = this.state.waiting
    const alone = (slot: number, next: Draft) => {
      const went = before.get(slot)?.next
      return went === undefined || JSON.stringify(went) === JSON.stringify(next) ? next : null
    }
    this.mark(answers, (slot, next) => ({
      unheard: true,
      ...(withNext && { next: alone(slot, next) }),
    }))
    try {
      return await send()
    } catch (error) {
      if (isRefused(error))
        this.mark(answers, (slot) => {
          const { unheard, next } = before.get(slot) ?? {}
          return { unheard, next }
        })
      throw error
    }
  }

  /** The answer to a question as it is now, for the API. */
  private answerTo = (slot: number): CvQuizAnswer => {
    const { questions, drafts, waiting } = this.state
    const question = questions.get(slot)
    const mine = waiting.get(slot)
    if (!question) return mine!.ready!.answer
    return mine ? answerFor(question, mine) : answerOf(question, drafts.get(slot) ?? {})
  }

  /**
   * Whether something about one question went in although it failed: by the API's word, or as the
   * question shows when it is read again (`there`).
   */
  private async wentIn(error: unknown, slot: number, there: (question: CvQuizQuestion) => boolean) {
    if (isRefused(error)) return false
    const made = fateOf(error) === 'made'
    try {
      await this.readAgain([slot])
    } catch {
      return made
    }
    const question = this.state.questions.get(slot)
    return made || (!!question && there(question))
  }

  /** Sends every answer waiting; true when nothing is left that could be sent. */
  flush = (): Promise<boolean> => this.queue(() => this.save())

  private async save(retry = true): Promise<boolean> {
    const done = () => {
      this.set({ save: { kind: 'saved', at: this.state.waiting.size > 0 ? null : Date.now() } })
      return true
    }
    const failed = () => {
      this.set({ save: { kind: onlineManager.isOnline() ? 'failed' : 'offline' } })
      return false
    }
    const isOpen = () => this.state.attempt.state === 'inProgress'
    if (this.state.waiting.size === 0 || !isOpen())
      return this.state.save.kind === 'saved' ? true : done()
    // Close to the end what waits goes with the finish, which is no failure to show.
    if (await this.isClosing()) return false
    if (!onlineManager.isOnline()) return failed()
    try {
      await this.readKeptPages()
    } catch {
      if (this.sendable().size === 0) return failed()
    }
    const batch = this.sendable()
    if (batch.size === 0) return done()
    this.set({ save: { kind: 'saving' } })
    try {
      await this.saveBatch(batch)
      return [...this.state.waiting.keys()].every((slot) => this.state.questions.has(slot))
        ? done()
        : failed()
    } catch (error) {
      if (!isOpen()) return done()
      try {
        const changed = isChanged(error)
        // Closed on another device; or saved, and only the questions weren't read again.
        if (changed || refusalOf(error) === 'questionClosed' || fateOf(error) === 'made') {
          if (changed) await this.settleChanged(error, draftsOf(batch))
          else await this.readAgain([...batch.keys()])
          if (retry) return await this.save(false)
        } else if (refusalOf(error) === 'notThisPage') {
          // Already on a later page: a lost Next, or another device.
          await this.catchUp()
          return done()
        }
      } catch {
        // Couldn't be read either: the answers go on waiting.
      }
      return failed()
    }
  }

  /** Saves these answers. One that doesn't fit its question must not keep the others back: it's marked,
   * and waits until the student changes it. */
  private async saveBatch(batch: Map<number, Waiting>): Promise<void> {
    const drafts = draftsOf(batch)
    const answers = [...batch.keys()].map(this.answerTo)
    try {
      const update = await this.noting(drafts, () => this.api.save(answers))
      this.written(update, drafts)
    } catch (error) {
      if (!isUnfit(error)) throw error
      const named = (quizProblemOf(error)?.unfit ?? []).filter((slot) => batch.has(slot))
      const unfit = named.length > 0 ? named : batch.size === 1 ? [...batch.keys()] : []
      this.refuse(unfit.filter((slot) => this.state.waiting.get(slot)?.draft === drafts.get(slot)))
      const rest = [...batch].filter(([slot]) => !unfit.includes(slot))
      if (named.length > 0 && rest.length > 0) await this.saveBatch(new Map(rest))
      else for (const one of rest) await this.saveBatch(new Map([one]))
    }
  }

  /** Campus Virtual doesn't take these as they are. */
  private refuse(slots: number[]) {
    const waiting = new Map(this.state.waiting)
    for (const slot of slots) {
      const now = waiting.get(slot)
      if (now) waiting.set(slot, { ...now, refused: true })
    }
    this.set({ waiting })
  }

  /** The attempt read where it is now; true when it's further than the page on screen. */
  private async catchUp(): Promise<boolean> {
    const read = await this.api.readPage()
    if (read.page === this.state.page) {
      this.take(read.attempt, read.questions)
      // No Next went in, so none of them took an answer along.
      this.mark(draftsOf(this.state.waiting), () => ({ next: undefined }))
      return false
    }
    const { waiting, questions } = this.state
    this.leaveBehind(
      [...waiting.keys()].filter((slot) => (questions.get(slot)?.page ?? 0) < read.page),
    )
    this.show(read)
    return true
  }

  /** Whether the attempt ended meanwhile (submitted on another device), or its grace period began. */
  private isOver = async () => (await this.lookUp()) === 'over'

  /** What the quiz says of the attempt, which can be asked at any time: `over` (or in its grace period),
   * only to be handed `in`, or it goes on. Its end there counts from then on: the teacher may have given
   * more time. */
  private async lookUp(): Promise<'over' | 'in' | 'goesOn'> {
    if (this.state.result) return 'over'
    const quiz = await this.atEnd.quiz()
    const { attempt } = this.state
    const listed = quiz.attempts.find((one) => one.id === attempt.id)
    const state = listed?.state
    if (state === 'finished' || state === 'abandoned') {
      await this.settleWaiting()
      this.end({ attemptId: attempt.id, state, quiz, leftOut: [] })
      return 'over'
    }
    if (state === 'overdue' && attempt.state !== 'overdue') {
      await this.settleWaiting()
      await this.beginGrace()
    }
    const { endsAt } = listed ?? {}
    const now = this.state.attempt
    const known = now.state === 'overdue' ? now.graceEndsAt : now.endsAt
    const isLater = !known || Date.parse(endsAt ?? '') - Date.parse(known) > 1000
    if (endsAt && state === now.state && isLater) {
      const end = now.state === 'overdue' ? { graceEndsAt: endsAt } : { endsAt }
      this.set({ attempt: { ...now, ...end } })
    }
    return state === 'overdue' ? 'over' : listed?.handIn ? 'in' : 'goesOn'
  }

  /** It takes no more, and something still waits here. It may be in all the same, its answer lost: asked to end
   * once more, the API says what isn't. */
  private async settleWaiting() {
    const batch = this.lastAnswers()
    if (batch.size === 0 && this.arrivedLate.size === 0) return
    for (const wait of [1000, 2000, 0]) {
      try {
        await this.finish(this.atEnd, batch, { confirm: false, timeUp: true })
        return
      } catch (error) {
        if (isUntakeable(error) || isHopeless(error) || !onlineManager.isOnline()) return
        await pause(wait)
      }
    }
  }

  /* ── Moving, checking, attaching ────────────────────────────────────────────────────────── */

  /** Free navigation: save, then read `target`. */
  goTo = async (target: number) => {
    // In the last seconds nothing is read: a page the student has seen shows as it is here, any other
    // can't be opened any more.
    const showSeen = () => {
      const { pageSlots, attempt } = this.state
      if (!pageSlots.has(target)) throw new ClosingError()
      this.set({ page: target, nextPage: target + 1 < attempt.pageCount ? target + 1 : null })
    }
    if (await this.isClosing()) return showSeen()
    await this.flush()
    // In its turn: read beside a save, it could show the answer from before it.
    await this.queue(async () => {
      try {
        this.show(await this.api.readPage(target))
      } catch (error) {
        if (!(error instanceof ClosingError)) throw error
        showSeen()
      }
    })
  }

  /** Sequential: submit this page and move on (there's no coming back). A file on its way goes first.
   * `from`: the page the student leaves; another one, turned to behind their back, isn't left unseen. */
  moveOn = async (from = this.state.page) => {
    const { page, nextPage, moving } = this.state
    if (page !== from || nextPage === null) return
    // A second tap must not take the next page, unseen, for this one.
    if (moving || performance.now() - this.movedAt < SETTLE_MS) return
    this.set({ moving: true })
    try {
      await this.uploaded()
      await this.queue(() => this.next(page, nextPage))
    } finally {
      this.movedAt = performance.now()
      this.set({ moving: false })
    }
  }

  private async next(page: number, target: number, retry = true): Promise<void> {
    const { questions, drafts, waiting, pageSlots } = this.state
    // Found on a later page meanwhile: that one wasn't what the student left.
    if (this.state.page !== page) return
    const slots = pageSlots.get(page) ?? []
    const going = new Map<number, Draft>()
    for (const slot of slots) {
      const input = questions.get(slot)?.input
      if (input && !input.readOnly && !waiting.get(slot)?.refused)
        going.set(slot, drafts.get(slot) ?? {})
    }
    const answers = [...going.keys()].map(this.answerTo)
    try {
      const read = await this.noting(going, () => this.api.next(target, answers), true)
      this.arrived(going)
      this.leaveBehind(slots.filter((slot) => this.state.waiting.has(slot)))
      this.show(read)
    } catch (error) {
      if (isChanged(error)) {
        await this.settleChanged(error, going)
        // Another answer than the one the student moved on with: they look at it first.
        const now = this.state
        const isOther = ([slot, draft]: [number, Draft]) =>
          !now.waiting.has(slot) &&
          !sameAnswer(questions.get(slot)!, draft, now.drafts.get(slot) ?? {})
        if ([...going].some(isOther)) return this.set({ changedElsewhere: true })
        if (retry) return this.next(page, target, false)
      } else if (isUnfit(error)) {
        // Which answer it is, the save finds out and marks.
        await this.save()
      } else if (await this.catchUp().catch(() => false)) return
      throw error
    }
  }

  /** Interactive behaviours: Check one question with what's in it now. */
  check = async (slot: number) => {
    const asked = this.state.drafts.get(slot) ?? {}
    await this.flush()
    await this.queue(async () => {
      for (let tries = 0; ; tries++) {
        const { questions, drafts } = this.state
        const question = questions.get(slot)
        const draft = drafts.get(slot) ?? {}
        // Another device's answer took its place: the student sees it first, no try is used up.
        if (!question || !sameAnswer(question, asked, draft)) return
        try {
          this.written(await this.api.check(this.answerTo(slot)), new Map([[slot, draft]]))
          return
        } catch (error) {
          const checked = ({ canCheck }: CvQuizQuestion) => !canCheck
          if (!isChanged(error)) {
            if (await this.wentIn(error, slot, checked)) return
            throw error
          }
          if (tries > 0) throw error
          await this.settleChanged(error, new Map([[slot, draft]]))
          // Checked already, and only its answer was lost.
          const now = this.state.questions.get(slot)
          if (now && checked(now)) return
        }
      }
    })
  }

  tryAgain = async (slot: number) => {
    const question = this.state.questions.get(slot)
    if (!question) return
    const draft = this.state.drafts.get(slot) ?? {}
    await this.queue(async () => {
      try {
        const update = await this.api.tryAgain(slot, question.sequenceCheck)
        this.written(update, new Map([[slot, draft]]))
      } catch (error) {
        if (!(await this.wentIn(error, slot, ({ canTryAgain }) => !canTryAgain))) throw error
      }
    })
  }

  flag = async (slot: number, flagged: boolean) => {
    const show = (value: boolean) => {
      const question = this.state.questions.get(slot)
      if (question)
        this.set({
          questions: new Map(this.state.questions).set(slot, { ...question, flagged: value }),
        })
    }
    // Shown at once; the answer from Campus Virtual settles it.
    show(flagged)
    try {
      await this.queue(async () => {
        const update = await this.api.flag(slot, flagged)
        this.take(update.attempt, update.questions)
      })
    } catch (error) {
      if (fateOf(error) !== 'made') show(!flagged)
    }
  }

  /**
   * An essay's attachments: exactly `kept` and the new `files`. An upload can take minutes, so it
   * doesn't hold the saves up, and leaves the text as it is saved: what is typed meanwhile stays.
   */
  attach = async (slot: number, kept: string[], files: File[]) => {
    const names = files.map(({ name }) => name)
    const again = new Map(this.state.again)
    again.delete(slot)
    this.set({ uploading: new Map(this.state.uploading).set(slot, names), again })
    const upload = this.upload(slot, kept, files)
    this.uploads.set(
      slot,
      upload.then(
        () => true,
        () => false,
      ),
    )
    try {
      await upload
    } catch (error) {
      const isOpen = this.state.attempt.state === 'inProgress'
      if (isOpen && !this.isEnding()) throw error
      if (isOpen) this.cut.set(slot, names)
      throw new ClosingError()
    } finally {
      this.uploads.delete(slot)
      const uploading = new Map(this.state.uploading)
      uploading.delete(slot)
      this.set({ uploading })
    }
  }

  private async upload(slot: number, kept: string[], files: File[]) {
    const { signal } = this.uploading
    await this.flush()
    // The list the student sees isn't what is there: what they add now would take the place of a file that
    // they can't see. They get to see it first.
    if (this.unseen.has(slot)) {
      await this.queue(() => this.readAgain([slot]))
      throw new UnseenFilesError(true)
    }
    const { questions, drafts, waiting } = this.state
    const question = questions.get(slot)
    if (!question) return
    const draft = drafts.get(slot) ?? {}
    // Of the text, only what couldn't be saved just now goes along.
    const mine = waiting.get(slot)
    const along = new Map(mine ? [[slot, draft]] : [])
    const { text, typedAt } = mine ? answerFor(question, mine) : {}
    const change = {
      sequenceCheck: question.sequenceCheck,
      ...(typeof text === 'string' && { text, typedAt: typedAt ?? undefined }),
      keep: kept,
      files,
      signal,
    }
    const wanted = [
      ...filesOf(question).flatMap(({ fileId, name }) => (kept.includes(fileId) ? [name] : [])),
      ...files.map(({ name }) => name),
    ]
    const { reads } = this
    try {
      const update = await this.noting(along, () => this.api.attach(slot, change))
      await this.queue(async () => {
        if (this.reads === reads) return this.written(update, along)
        // Something else was read or saved meanwhile, and each may miss what the other did.
        await this.readAgain([slot]).catch(() => {
          // Of this word, then, only the files are sure to be news.
          this.arrived(along)
          const now = this.state.questions.get(slot)
          const [fresh] = update.questions.filter((one) => one.slot === slot).map(filesOf)
          if (!now?.input?.essay || !fresh) return
          const input = { ...now.input, essay: { ...now.input.essay, files: fresh } }
          this.set({ questions: new Map(this.state.questions).set(slot, { ...now, input }) })
        })
      })
    } catch (error) {
      if (quizProblemOf(error)?.filesKept) {
        const names = files.map(({ name }) => name)
        this.arrivedLate.set(slot, names)
        return
      }
      const isThere = (now: CvQuizQuestion) => sameNames(filesOf(now), wanted)
      if (fateOf(error) === 'made') this.unseen.add(slot)
      if (await this.queue(() => this.wentIn(error, slot, isThere))) {
        if (this.unseen.has(slot)) throw new UnseenFilesError(false)
        return
      }
      // Another device was there first: read again, so that the next try can go in.
      if (isChanged(error)) await this.queue(() => this.readAgain([slot])).catch(() => undefined)
      throw error
    }
  }

  /** The student doesn't want to wait for the files on their way, or there is no time left for them. */
  stopUploads = () => {
    this.uploading.abort()
    this.uploading = new AbortController()
  }

  /** Once no file is on its way any more. One that didn't get in is for the student to see first. */
  private async uploaded() {
    const gotIn = await Promise.all(this.uploads.values())
    if (gotIn.includes(false)) throw new Error("A file wasn't uploaded")
  }

  summary = async () => {
    await this.flush()
    return this.api.summary()
  }

  /* ── The end ────────────────────────────────────────────────────────────────────────────── */

  /** The attempt takes no more: what still waits, and files that were on their way, it may not have. */
  private takesNoMore(more: Partial<AttemptState> = {}) {
    const { waiting, uploading, unsent, again } = this.state
    const missing = new Map(unsent)
    for (const [slot, { draft }] of waiting) missing.set(slot, { draft, files: [] })
    // More than one lot for a question: an upload that came too late, and what was added after it.
    for (const [slot, files] of [...again, ...this.cut, ...this.arrivedLate, ...uploading]) {
      const { draft = null, files: others = [] } = missing.get(slot) ?? {}
      missing.set(slot, { draft, files: [...new Set([...others, ...files])] })
    }
    this.cut.clear()
    this.arrivedLate.clear()
    this.set({
      unsent: missing,
      waiting: new Map(),
      aside: new Map(),
      again: new Map(),
      save: { kind: 'saved', at: missing.size > 0 ? null : Date.now() },
      ...more,
    })
  }

  private end(finished: CvQuizFinish) {
    if (this.state.result) return
    this.takesNoMore({
      attempt: { ...this.state.attempt, state: finished.state },
      ...(finished.state === 'abandoned' ? { timeUp: 'abandon' } : { result: finished }),
    })
  }

  /** The grace period: the answers can't change any more, only Submit is left. */
  private async beginGrace() {
    this.takesNoMore({ attempt: { ...this.state.attempt, state: 'overdue' } })
    // For its end.
    const read = await this.atEnd.readPage(this.state.page).catch(() => null)
    if (read) this.take(read.attempt, read.questions)
    if (this.graceLeft() === null) void this.askGraceEnd()
  }

  /** Its end couldn't be read: asked for until it is known. The quiz's card says it too. */
  private async askGraceEnd() {
    for (let tries = 0; !this.dropped && this.isRunning && this.graceLeft() === null; tries++) {
      await pause(tries < 6 ? ASK_EVERY_MS : ASK_LATER_MS)
      await this.lookUp().catch(() => null)
    }
    this.watchClock()
  }

  /** Ends the attempt with these answers; the ones it took don't wait any more. */
  private async finish(
    api: AttemptApi,
    batch: Map<number, Waiting>,
    how: { confirm: boolean; timeUp: boolean },
  ): Promise<CvQuizFinish> {
    const went = draftsOf(batch)
    const answers = [...batch.keys()].map(this.answerTo)
    const filesKept = [...this.arrivedLate.keys()]
    const finished = await this.noting(went, () => api.finish({ ...how, answers, filesKept }))
    const out = leftOutOf(finished, [...batch.keys(), ...filesKept])
    for (const slot of out) went.delete(slot)
    this.arrived(went)
    for (const slot of filesKept) if (!out.includes(slot)) this.arrivedLate.delete(slot)
    // Its end hasn't come there yet: not handed in.
    if (finished.state === 'inProgress') throw new Error('The attempt is still in progress')
    return finished
  }

  /** Submits, after the two confirmations. False: something was answered elsewhere, and shows now. */
  submit = async (): Promise<boolean> => {
    this.confirmed = true
    try {
      await this.uploaded()
      if (await this.queue(() => this.submitSaved())) return true
      this.confirmed = false
      return false
    } catch (error) {
      if (this.state.result) return true
      if (!this.isEnding()) {
        this.confirmed = false
        throw error
      }
    }
    // Its last seconds: it goes as the end does, with the answers and without a read, and is tried until
    // it is in. The other devices aren't waited for any more.
    this.hurry.abort()
    await this.outOfTime()
    // The end went out just before this Submit: only its grace period has begun.
    const isIn = this.state.result !== null || this.state.attempt.state !== 'overdue'
    return isIn || (await this.queue(() => this.submitSaved()))
  }

  private async submitSaved(): Promise<boolean> {
    if (this.state.result) return true
    const before = this.elsewhere
    if (!(await this.save())) throw new Error('The answers could not be saved')
    if (this.elsewhere !== before) return false
    // It ended meanwhile: its result shows.
    if (this.state.result) return true
    try {
      this.end(await this.finish(this.api, new Map(), { confirm: true, timeUp: false }))
      return true
    } catch (error) {
      // Perhaps only its answer was lost: Campus Virtual knows whether it's in.
      if (await this.isIn(error)) return true
      throw error
    }
  }

  /** Whether a submission that failed is in all the same: its result shows then. When the API says that
   * it is, that is worth asking for more than once. */
  private async isIn(error: unknown): Promise<boolean> {
    if (isRefused(error)) return false
    const look = async () => (await this.isOver().catch(() => false)) && !!this.state.result
    if (await look()) return true
    for (const wait of fateOf(error) === 'made' ? LOOK_AFTER : []) {
      await pause(wait)
      if (await look()) return true
    }
    return false
  }

  private outOfTime = (): Promise<void> => {
    this.ending ??= this.handInLast().finally(() => {
      this.ending = null
    })
    return this.ending
  }

  /** What the student reads while the attempt is ended from here. In a quiz with a grace period nothing is
   * submitted unless they do it. */
  private sayEnding = (how: HandingIn | 'soon') => {
    const { overdue } = this.state.attempt
    const isEnding = how === 'ending' || how === 'soon'
    const isGrace = overdue === 'gracePeriod'
    this.set({ timeUp: !isEnding ? how : this.confirmed ? 'sending' : isGrace ? 'grace' : how })
  }

  /** What can go with the finish: also what was kept from before, whose page there was no time to read. */
  private lastAnswers = () =>
    new Map(
      [...this.state.waiting].filter(
        ([slot, { refused, ready }]) => !refused && (this.state.questions.has(slot) || ready),
      ),
    )

  /** Nothing to hand in from here, and not submitted: other devices go first. The quiz is asked meanwhile
   * whether it's over, or got more time. */
  private async othersGo(): Promise<'extended' | 'over' | null> {
    const nothing =
      !this.confirmed &&
      this.lastAnswers().size === 0 &&
      this.uploads.size === 0 &&
      this.arrivedLate.size === 0
    const since = -(this.left() ?? 0)
    if (!nothing || since > ASK_UNTIL_MS) return null
    this.hurry = new AbortController()
    // Nothing is sent yet.
    this.sayEnding(onlineManager.isOnline() ? 'soon' : 'offline')
    const news = async () => {
      const now = await this.lookUp()
      if (now === 'over') return now
      // It isn't time yet there: the clock here is wrong.
      if (now === 'goesOn' && this.isLate()) await this.askTime()
      return this.isLate() ? null : 'extended'
    }
    const wait = othersFirst(this.state.attempt.overdue) - since
    return letOthersGo(wait, news, this.hurry.signal)
  }

  /** Nearly no time is left: more than that, and the attempt got more. */
  private isLate = () => (this.left() ?? 0) <= EXTENDED_MS

  /** It got more time: the student goes on. */
  private goOn() {
    this.confirmed = false
    this.set({ timeUp: null })
    this.watchClock()
  }

  /** The end isn't near any more. Files that it came before have to be added again. */
  private giveBackFiles() {
    if (this.cut.size + this.arrivedLate.size === 0 || (this.left() ?? 0) <= CLOSING_MS) return
    const again = new Map(this.state.again)
    for (const [slot, files] of [...this.cut, ...this.arrivedLate])
      again.set(slot, [...new Set([...(again.get(slot) ?? []), ...files])])
    this.cut.clear()
    this.arrivedLate.clear()
    this.set({ again })
  }

  /** Time's up, or as good as: ended as the quiz says (handed in, a grace period, or not counted), or
   * handed in because the student said so. */
  private async handInLast() {
    if (this.state.result || this.state.attempt.state !== 'inProgress') return
    window.clearTimeout(this.saveTimer)
    if (Math.abs(this.drift()) >= DRIFT_MS) {
      await this.askTime()
      if (!this.isLate()) return this.watchClock()
    }
    const news = await this.othersGo()
    if (this.dropped || news === 'over' || this.state.result) return
    if (news === 'extended') return this.goOn()
    let early = false
    const ended = await handIn<CvQuizFinish>({
      finish: async () => {
        // A save on its way goes first, and files that arrive now go in with the finish.
        await Promise.race([this.last, pause(LAST_SAVE_WAIT_MS)])
        await Promise.race([Promise.all(this.uploads.values()), pause(LAST_FILES_WAIT_MS)])
        this.stopUploads()
        if (this.dropped) throw new ClosingError()
        // Submitted by the student at the last moment.
        if (this.state.result) return this.state.result
        early = false
        const batch = this.lastAnswers()
        try {
          return await this.finish(this.atEnd, batch, { confirm: this.confirmed, timeUp: true })
        } catch (error) {
          early = refusalOf(error) === 'timeNotUp'
          // Answers it can't take must not keep the attempt from being handed in.
          if (!early && isUntakeable(error)) this.refuse([...batch.keys()])
          throw error
        }
      },
      look: async () => {
        if (early) {
          // Perhaps it got more time, or what isn't over is its grace period.
          const read = await this.atEnd.readPage()
          this.take(read.attempt, read.questions)
          if (read.attempt.state === 'overdue') return 'overdue'
          return this.isLate() ? 'running' : 'extended'
        }
        // After any other failure the next try says itself how it ended.
        return 'running'
      },
      ...inThisBrowser,
      hopeless: (error) => this.dropped || isHopeless(error),
      say: this.sayEnding,
    })
    if (this.dropped) return
    if (ended === 'gone') this.takesNoMore({ timeUp: 'abandon' })
    else if (ended === 'extended') this.goOn()
    else if (ended === 'overdue' || ended.state === 'overdue') {
      this.set({ timeUp: 'grace' })
      await this.beginGrace()
    } else {
      this.set({ timeUp: this.confirmed ? null : 'auto' })
      this.end(ended)
    }
  }

  /**
   * The grace period ran out without a Submit from here. How the attempt ended only Campus Virtual knows:
   * it may have been submitted on another device, or have got more time; and it still takes a Submit for a
   * moment. It is asked until it says so.
   */
  private async graceOver() {
    if (this.asking) return
    this.asking = true
    if (Math.abs(this.drift()) >= DRIFT_MS) await this.askTime()
    for (;;) {
      const left = this.graceLeft()
      if (this.dropped || !this.isRunning || left === null || left > 0) break
      this.set({ timeUp: left > -TAKES_FOR_MS ? 'graceEnds' : 'asking' })
      try {
        await this.isOver()
        // More time: said at once.
        if (!this.isRunning || (this.graceLeft() ?? 0) > 0) continue
      } catch (error) {
        if (isHopeless(error)) this.takesNoMore({ timeUp: 'abandon' })
      }
      await pause(left > -3 * TAKES_FOR_MS ? ASK_EVERY_MS : ASK_LATER_MS)
    }
    this.asking = false
    if (this.dropped || !this.isRunning) return
    this.set({ timeUp: 'grace' })
    this.watchClock()
  }
}
