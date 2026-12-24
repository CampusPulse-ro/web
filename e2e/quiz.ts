import type { components } from '../src/api/schema.d.ts'
import { NOW } from './data.ts'

type Schemas = components['schemas']
export const QUIZ = 90

export interface Finish {
  answers: Schemas['CampusVirtualQuizAnswer'][]
  confirm: boolean
}

const ASKED = [
  { html: '<p>Name an amphibian:</p>', type: 'shortanswer' },
  { html: '<p>What does a duck say?</p>', type: 'shortanswer' },
]

/** A quiz of two questions, one per page, with the student's attempt. */
export class MadeUpQuiz {
  state: 'none' | 'inProgress' | 'overdue' | 'finished' | 'abandoned' = 'none'
  /** The attempt's time, from its start. */
  seconds: number | null = null
  /** After it, the time in which only the student submits. */
  graceSeconds: number | null = null
  readonly texts = ['', '']
  /** An API that sees to the end of an attempt; an older one doesn't say so. */
  seesToTheEnd = true

  get quiz(): Schemas['CampusVirtualQuiz'] {
    const at = NOW.toISOString()
    return {
      cmid: QUIZ,
      id: 9,
      courseId: 3,
      name: 'Lab quiz',
      introHtml: '',
      opensAt: null,
      closesAt: null,
      state: 'open',
      maxGrade: 10,
      rules: {
        timeLimitSeconds: this.seconds,
        attemptsAllowed: null,
        password: false,
        secureWindow: false,
        safeExamBrowser: false,
        sequential: false,
        questionsPerPage: 1,
        overdue: this.overdue,
        graceSeconds: this.graceSeconds,
        behaviour: 'deferredfeedback',
      },
      attemptMode: 'inApp',
      // An API from before it doesn't send the field at all.
      attemptEnds: this.seesToTheEnd,
      reason: null,
      unsupportedTypes: [],
      canStart: this.state === 'none',
      preventReasons: [],
      accessRules: [],
      attempts:
        this.state === 'none'
          ? []
          : [
              {
                id: 7,
                number: 1,
                state: this.state,
                startedAt: at,
                finishedAt: this.state === 'finished' ? at : null,
                grade: this.state === 'finished' ? 5 : null,
                reviewAvailable: false,
                reviewOpensAt: null,
                endsAt: this.attempt.endsAt,
                handIn: false,
              },
            ],
      bestGrade: null,
      overallFeedbackHtml: null,
      cvUrl: 'https://cv.example/mod/quiz/view.php?id=90',
      restrictions: { secureWindow: false, openBook: false },
      watched: false,
    }
  }

  private get overdue() {
    return this.graceSeconds === null ? 'autoSubmit' : 'gracePeriod'
  }

  private get attempt(): Schemas['CampusVirtualQuizAttemptInfo'] {
    const { seconds, graceSeconds, state } = this
    const after = (time: number) => new Date(NOW.getTime() + time * 1000).toISOString()
    return {
      id: 7,
      quizId: 9,
      number: 1,
      state: state === 'none' ? 'inProgress' : state,
      startedAt: NOW.toISOString(),
      endsAt: seconds === null ? null : after(seconds),
      graceEndsAt: state === 'overdue' ? after(seconds! + graceSeconds!) : null,
      timed: seconds !== null,
      overdue: this.overdue,
      sequential: false,
      pageCount: ASKED.length,
      currentPage: 0,
      serverTime: NOW.toISOString(),
    }
  }

  private question(page: number): Schemas['CampusVirtualQuizQuestion'] {
    const text = this.texts[page]
    return {
      slot: page + 1,
      number: String(page + 1),
      type: ASKED[page].type,
      page,
      state: text ? 'answered' : 'notAnswered',
      mark: null,
      maxMark: 1,
      flagged: false,
      sequenceCheck: 1,
      savedAt: text ? NOW.toISOString() : null,
      blockedByPrevious: false,
      html: ASKED[page].html,
      input: { kind: 'text', readOnly: false, text },
      validationError: null,
      feedbackHtml: null,
      rightAnswerHtml: null,
      canCheck: false,
      canTryAgain: false,
      triesLeft: null,
    }
  }

  start(): Schemas['CampusVirtualQuizAttemptStart'] {
    this.state = 'inProgress'
    return { new: true, page: this.page(0) }
  }

  page(page: number): Schemas['CampusVirtualQuizAttemptPage'] {
    return {
      attempt: this.attempt,
      page,
      nextPage: page + 1 < ASKED.length ? page + 1 : null,
      questions: [this.question(page)],
    }
  }

  private take(answers: Schemas['CampusVirtualQuizAnswer'][]) {
    for (const { slot, text } of answers) this.texts[slot - 1] = text ?? ''
  }

  save(answers: Schemas['CampusVirtualQuizAnswer'][]): Schemas['CampusVirtualQuizAttemptUpdate'] {
    this.take(answers)
    return { attempt: this.attempt, questions: answers.map(({ slot }) => this.question(slot - 1)) }
  }

  get summary(): Schemas['CampusVirtualQuizAttemptSummary'] {
    const questions = ASKED.map((_, page) => {
      const { slot, number, type, state, flagged, blockedByPrevious } = this.question(page)
      return { slot, number, type, page, state, flagged, blockedByPrevious }
    })
    return {
      attempt: this.attempt,
      questions: questions as Schemas['CampusVirtualQuizSummaryQuestion'][],
      notAnswered: questions.filter(({ state }) => state === 'notAnswered').length,
      flagged: 0,
    }
  }

  finish({ answers, confirm }: Finish): Schemas['CampusVirtualQuizAttemptFinish'] {
    this.take(answers)
    if (this.state !== 'abandoned')
      this.state = this.graceSeconds === null || confirm ? 'finished' : 'overdue'
    return { attemptId: 7, state: this.state, quiz: this.quiz, leftOut: [] }
  }
}
