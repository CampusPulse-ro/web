import { ApiError } from '../api/client'
import type {
  CvQuiz,
  CvQuizAnswer,
  CvQuizFinish,
  CvQuizPage,
  CvQuizQuestion,
  CvQuizUpdate,
} from '../api/useCvQuizzes'
import { CLOSING_MS, type AttemptApi } from '../activities/quiz/attemptApi'

interface Asked {
  slot: number
  page: number
  text: string
  files: string[]
  savedAt: number | null
  /** When the answer it has was given, if it said so. */
  typedAt: number
  step: number
  closed: boolean
}
type Call = keyof AttemptApi
/** What becomes of an attempt whose time is up. */
type Rule = 'autosubmit' | 'grace' | 'abandon'
/** What goes wrong with a call: `gateway`: it never arrives (502); `lost`: it does, its answer doesn't;
 * `half`: a Next's answers are in, but the page didn't turn; `written`: it does, but reading it again
 * fails, and the API says so. */
type Fault = 'gateway' | 'lost' | 'half' | 'written'

const refusal = (type: string, more: object = {}, status = 409) =>
  new ApiError(status, { type: `campus-virtual-${type}`, ...more })

const MINUTE = 60_000
/** The API takes the end this much early: its clock and a device's may differ. */
const EARLY_MS = 5000

/**
 * One attempt as the API and Moodle handle it, for the attempt's tests: text questions, by the API's
 * contract for its end (api #146). From `CLOSING_MS` before it, the attempt is only handed in; Moodle
 * takes the last answers with that for a minute after. An answer with "!" doesn't fit its question.
 */
export class QuizServer {
  state: CvQuizPage['attempt']['state'] = 'inProgress'
  currentPage = 0
  readonly questions: Asked[]
  readonly calls: string[] = []
  /** The pages that were left by Next, and what each finish brought. */
  readonly left: number[] = []
  readonly finishes: number[] = []
  /** Refuses an answer without saying which. */
  unnamed = false
  /** How long a call takes until it is done, and its answer to come back after that (ms). */
  readonly slow: Partial<Record<Call, [number, number]>> = {}
  graceEndsAt: number | null = null
  /** It ends because the quiz closes, not by a time limit. Once it is all over (with a grace period, after
   * that), Moodle doesn't say its rules any more. */
  closes = false
  /** Its clock against the device's, which a test may have changed. */
  ahead = 0
  /** An essay's files that arrived in the last seconds, by question. */
  private readonly kept = new Map<number, string[]>()
  private readonly faults: [Call, Fault][] = []
  private fails: Fault | null = null

  endsAt: number | null
  private readonly rule: Rule
  private readonly sequential: boolean

  constructor(endsAt: number | null = null, rule: Rule = 'autosubmit', sequential = false) {
    this.endsAt = endsAt
    this.rule = rule
    this.sequential = sequential
    this.questions = [1, 2, 3].map((slot) => ({
      slot,
      page: slot - 1,
      text: '',
      files: [],
      savedAt: null,
      typedAt: 0,
      step: 1,
      closed: false,
    }))
  }

  /** The next time `call` is made, it goes wrong. */
  fault(call: Call, how: Fault) {
    this.faults.push([call, how])
  }

  text = (slot: number) => this.at(slot).text
  files = (slot: number) => this.at(slot).files

  /** Another device answers, a moment after what was just typed here. */
  elsewhere(slot: number, text: string) {
    Object.assign(this.at(slot), { text, savedAt: Date.now(), typedAt: Date.now() + 1 })
  }

  /** The phone hands it in with an answer it hadn't sent yet, given at `typedAt`. */
  phoneHandsIn(slot: number, text: string, typedAt: number) {
    const answer = { slot, sequenceCheck: 0, text, typedAt: this.iso(typedAt) } as CvQuizAnswer
    return this.finish({ confirm: false, timeUp: true, answers: [answer], filesKept: [] })
  }

  private at = (slot: number) => this.questions.find((question) => question.slot === slot)!

  /** Its grace period ran out, and Moodle's own clean-up came by. */
  private isGone = () => this.state === 'overdue' && Date.now() > this.graceEndsAt! + 70 * 1000

  /** Nobody handed it in: Moodle ends it by itself, a while after its time. */
  expire() {
    this.state =
      this.rule === 'grace' ? 'overdue' : this.rule === 'abandon' ? 'abandoned' : 'finished'
    if (this.rule === 'grace') this.graceEndsAt = this.endsAt! + 10 * MINUTE
  }

  /** A moment as this server tells it. */
  private iso = (at: number) => new Date(at + this.ahead).toISOString()

  /** What every call about the attempt goes through, but the finish. */
  private touch(files?: { slot: number; names: string[] }) {
    if (this.isGone()) this.state = 'abandoned'
    if (this.state === 'finished' || this.state === 'abandoned')
      throw refusal('quiz-not-allowed', { refusal: 'notInProgress' })
    const end = this.state === 'overdue' ? this.graceEndsAt : this.endsAt
    if (end === null || Date.now() < end - CLOSING_MS) {
      // Once it has ended, they are in, or named when it's asked to end again.
      if (this.state === 'inProgress') this.kept.clear()
      return
    }
    if (files) this.kept.set(files.slot, files.names)
    const endsAt = this.iso(end)
    throw refusal('quiz-hand-in', { endsAt, ...(files && { filesKept: true }) })
  }

  private ruleSaid = () => {
    const over = this.endsAt! + (this.rule === 'grace' ? 10 * MINUTE : 0)
    if (this.closes && Date.now() >= over) return null
    return { autosubmit: 'autoSubmit', grace: 'gracePeriod', abandon: 'autoAbandon' }[this.rule]
  }

  private info = (): CvQuizPage['attempt'] =>
    ({
      id: 7,
      quizId: 1,
      number: 1,
      state: this.state,
      startedAt: null,
      endsAt: this.endsAt === null ? null : this.iso(this.endsAt),
      graceEndsAt: this.graceEndsAt === null ? null : this.iso(this.graceEndsAt),
      timed: !this.closes,
      overdue: this.ruleSaid(),
      sequential: this.sequential,
      pageCount: this.questions.length,
      currentPage: this.currentPage,
      serverTime: this.iso(Date.now()),
    }) as unknown as CvQuizPage['attempt']

  private read = ({ slot, page, text, files, savedAt, step, closed }: Asked) =>
    ({
      slot,
      page,
      number: String(slot),
      type: 'shortanswer',
      state: text ? 'answered' : 'notAnswered',
      sequenceCheck: step,
      savedAt: savedAt === null ? null : new Date(savedAt).toISOString(),
      flagged: false,
      canCheck: !closed,
      canTryAgain: closed,
      input: {
        kind: 'text',
        readOnly: closed,
        text,
        unit: null,
        essay: { files: files.map((name) => ({ fileId: name, name })) },
      },
    }) as unknown as CvQuizQuestion

  page(target = this.currentPage): CvQuizPage {
    this.touch()
    const questions =
      this.state === 'overdue' ? [] : this.questions.filter((q) => q.page === target)
    if (this.sequential && target !== this.currentPage)
      throw refusal('quiz-not-allowed', { refusal: 'notThisPage' })
    return {
      attempt: this.info(),
      page: target,
      nextPage: target + 1 < this.questions.length ? target + 1 : null,
      questions: questions.map(this.read),
    }
  }

  private update = (slots: number[]): CvQuizUpdate => {
    this.touch()
    return { attempt: this.info(), questions: slots.map((slot) => this.read(this.at(slot))) }
  }

  /** Answered later somewhere else, or, by an answer that doesn't say when it was given, since its read. */
  private isNewer = ({ slot, typedAt, sequenceCheck, savedAt }: CvQuizAnswer) => {
    const at = this.at(slot)
    if (typedAt) return at.typedAt > Date.parse(typedAt)
    if (at.step !== sequenceCheck) return true
    return savedAt ? (at.savedAt ?? 0) > Date.parse(savedAt) : at.text !== ''
  }

  private write(answers: CvQuizAnswer[]) {
    const changed = answers.filter(this.isNewer).map(({ slot }) => slot)
    if (changed.length > 0) throw refusal('quiz-changed', { slots: changed })
    if (answers.some(({ slot }) => this.at(slot).closed))
      throw refusal('quiz-not-allowed', { refusal: 'questionClosed' })
    const unfit = answers.filter(({ text }) => text?.includes('!'))
    if (unfit.length > 0)
      throw refusal(
        'invalid-input',
        this.unnamed ? {} : { inputProblems: unfit.map(({ slot }) => ({ kind: 'answer', slot })) },
        400,
      )
    for (const { slot, text, typedAt } of answers) {
      const at = this.at(slot)
      if (typedAt) at.typedAt = Date.parse(typedAt)
      if (text !== undefined && text !== null && text !== at.text)
        Object.assign(at, { text, savedAt: Date.now() })
    }
  }

  /** The quiz's card, which can be read at any time and changes nothing. */
  private quiz = () => {
    if (this.isGone()) this.state = 'abandoned'
    const { state } = this
    const end = state === 'overdue' ? this.graceEndsAt : state === 'inProgress' ? this.endsAt : null
    const endsAt = end === null ? null : this.iso(end)
    const handIn = end !== null && Date.now() >= end - CLOSING_MS
    return { attempts: [{ id: 7, state, endsAt, handIn }] } as unknown as CvQuiz
  }

  private finish(body: Parameters<AttemptApi['finish']>[0]): CvQuizFinish {
    const { confirm, timeUp, answers, filesKept } = body
    if (this.isGone()) this.state = 'abandoned'
    // By what is there now, whoever asks: another device than the one that ended it, too.
    const isOut = ({ slot, text }: CvQuizAnswer) =>
      text !== undefined && text !== null && this.at(slot).text !== text
    const isLost = (slot: number) => {
      const there = this.at(slot).files
      return !this.kept.get(slot)?.every((name) => there.includes(name))
    }
    const done = () =>
      ({
        attemptId: 7,
        state: this.state,
        quiz: this.quiz(),
        leftOut: [
          ...new Set([
            ...answers.filter(isOut).map(({ slot }) => slot),
            ...(filesKept ?? []).filter(isLost),
          ]),
        ],
      }) as CvQuizFinish
    if (this.state === 'finished' || this.state === 'abandoned') return done()
    if (this.state === 'overdue') {
      if (!confirm) return done()
      // What changes in the grace period is refused; the last answers of one whose time was up are left out.
      if (answers.length > 0 && !timeUp) throw refusal('quiz-not-allowed', { refusal: 'overdue' })
      this.state = 'finished'
      return done()
    }
    if (!timeUp) this.write(answers)
    else if (!confirm && (this.endsAt === null || Date.now() < this.endsAt - EARLY_MS))
      throw refusal('quiz-not-allowed', {
        refusal: 'timeNotUp',
        endsAt: this.endsAt === null ? undefined : this.iso(this.endsAt),
      })
    const late = this.endsAt !== null && Date.now() > this.endsAt + MINUTE
    const usable = answers.filter(
      (answer) => !late && !this.isNewer(answer) && !answer.text?.includes('!'),
    )
    this.write(usable)
    if (!late) for (const [slot, names] of this.kept) this.at(slot).files = names
    this.expire()
    // In time, it counts also in a quiz that doesn't count late ones.
    if (confirm || (this.rule === 'abandon' && !late)) this.state = 'finished'
    return done()
  }

  private async call<T>(name: Call, run: () => T): Promise<T> {
    this.calls.push(name)
    const fault = this.faults.findIndex(([call]) => call === name)
    const how = fault < 0 ? null : this.faults.splice(fault, 1)[0][1]
    const [before, after] = this.slow[name] ?? [0, 0]
    const pass = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
    if (before) await pass(before)
    if (how === 'gateway') throw new ApiError(502, 'Bad Gateway')
    this.fails = how
    try {
      const answer = run()
      if (how === 'lost') throw new TypeError('Failed to fetch')
      if (how === 'written') throw refusal('written', {}, 502)
      return answer
    } finally {
      if (after) await pass(after)
    }
  }

  readonly api: AttemptApi = {
    readPage: (page) => this.call('readPage', () => this.page(page)),
    // Can be read at any time.
    quiz: () => this.call('quiz', this.quiz),
    summary: () =>
      this.call('summary', () => {
        this.touch()
        return { questions: this.questions.map(this.read) } as never
      }),
    save: (answers) =>
      this.call('save', () => {
        this.touch()
        if (this.sequential && answers.some(({ slot }) => this.at(slot).page !== this.currentPage))
          throw refusal('quiz-not-allowed', { refusal: 'notThisPage' })
        this.write(answers)
        return this.update(answers.map(({ slot }) => slot))
      }),
    next: (page, answers) =>
      this.call('next', () => {
        this.touch()
        if (page !== this.currentPage + 1)
          throw refusal('quiz-not-allowed', { refusal: 'notThisPage' })
        this.write(answers)
        if (this.fails === 'half') {
          for (const { slot } of answers) this.at(slot).step++
          throw refusal('unavailable', { mayBeWritten: true }, 502)
        }
        this.left.push(this.currentPage)
        this.currentPage = page
        return this.page(page)
      }),
    check: (answer) =>
      this.call('check', () => {
        this.touch()
        this.write([answer])
        const question = this.at(answer.slot)
        question.closed = true
        question.step++
        return this.update([answer.slot])
      }),
    tryAgain: (slot) =>
      this.call('tryAgain', () => {
        this.touch()
        const question = this.at(slot)
        question.closed = false
        question.step++
        return this.update([slot])
      }),
    flag: (slot) => this.call('flag', () => this.update([slot])),
    attach: async (slot, { text, typedAt, keep, files, signal }) => {
      const names = [...keep, ...files.map(({ name }) => name)]
      const upload = this.call('attach', () => {
        this.touch({ slot, names })
        const at = this.at(slot)
        const isNewer = typedAt !== undefined && at.typedAt > Date.parse(typedAt)
        if (text !== undefined && !isNewer) at.text = text
        Object.assign(at, { files: names, savedAt: Date.now() })
        return this.update([slot])
      })
      const stopped = new Promise<never>((_, reject) => {
        const stop = () => reject(new DOMException('The upload was stopped', 'AbortError'))
        signal?.addEventListener('abort', stop)
      })
      return Promise.race([upload, stopped])
    },
    finish: (body) =>
      this.call('finish', () => {
        this.finishes.push(body.answers.length)
        return this.finish(body)
      }),
  }
}
