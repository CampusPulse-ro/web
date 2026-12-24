import type { CvQuizAnswer, CvQuizQuestion } from '../../api/useCvQuizzes'
import { answered, answerOf, draftOf, essayText, type Draft } from './answers'

/** An answer Campus Virtual doesn't have yet, as it's kept in this browser too. */
export interface Waiting {
  draft: Draft
  /** When the student gave it, on the server's clock: of two devices' answers the last one given counts,
   * however late it arrives (api #146). Null: kept by an older version, which didn't say. */
  typedAt: string | null
  /** An answer to the question went out and no word came back: it may be there. */
  unheard?: boolean
  /** What went with a sequential quiz's Next that no word came back from. Null: more than one did, with
   * different answers, so which of them is in can't be known. */
  next?: Draft | null
  /** Campus Virtual doesn't take it as it is: it waits until the student changes it. */
  refused?: boolean
  /** Ready to go, in the copy kept in this browser: a page opened around the end sends it without
   * reading its question (`keeping.ts`). */
  ready?: { answer: CvQuizAnswer; number: string | null }
}

/** A waiting answer as the API takes it. */
export const answerFor = (
  question: CvQuizQuestion,
  { draft, typedAt, unheard }: Waiting,
): CvQuizAnswer => ({ ...answerOf(question, draft, unheard), typedAt: typedAt ?? undefined })

/**
 * Whether two answers say the same: an essay by its words (Moodle tidies its HTML), a text or a blank
 * without the spaces around it, choices and parts in any order.
 */
export function sameAnswer(question: CvQuizQuestion, a: Draft, b: Draft): boolean {
  const said = (draft: Draft) => {
    if (question.input?.kind === 'essay') return essayText(question, draft.text ?? '').trim()
    const { choice, choices, text, unit, parts, order } = answerOf(question, draft)
    return JSON.stringify([
      choice ?? null,
      [...(choices ?? [])].sort(),
      (text ?? '').trim(),
      unit ?? null,
      Object.entries(parts ?? {})
        .map(([id, values]) => [id, values.map((value) => value.trim())] as const)
        .sort(([x], [y]) => (x < y ? -1 : 1)),
      order ?? null,
    ])
  }
  return said(a) === said(b)
}

/**
 * What becomes of a waiting answer when its question is read: it goes on waiting, nothing is left to
 * send (Campus Virtual has it), or it was answered somewhere else and takes no other. Which of two
 * answers was given last the API says when this one is sent, not a read.
 */
export function settle(
  question: CvQuizQuestion,
  { draft, typedAt }: Waiting,
): 'waits' | 'done' | 'elsewhere' {
  if (!question.input) return 'done'
  const there = draftOf(question)
  const same = sameAnswer(question, there, draft)
  // Closed meanwhile (checked on another device): it takes no answer any more.
  if (question.input.readOnly) return same ? 'done' : 'elsewhere'
  // An essay whose words are the same may still have new formatting to send.
  if (same && !(question.input.kind === 'essay' && there.text !== draft.text)) return 'done'
  const empty = question.state === 'notAnswered' || !answered(question, there)
  return typedAt !== null || empty ? 'waits' : 'elsewhere'
}

/** Whether an answer went in with a Next that no word came back from: the attempt is on a later page
 * now, so that Next did arrive. */
export const wentWithNext = (question: CvQuizQuestion | undefined, { draft, next }: Waiting) =>
  !!next &&
  (question ? sameAnswer(question, next, draft) : JSON.stringify(next) === JSON.stringify(draft))

/** The attempt's questions as last read, the answers on screen, and the ones that aren't sent. */
export interface Answers {
  questions: Map<number, CvQuizQuestion>
  drafts: Map<number, Draft>
  waiting: Map<number, Waiting>
  /** This browser's answers that a newer one from elsewhere took the place of; the student can take
   * them back. */
  aside: Map<number, Draft>
}

/** Questions read again: what waits is settled, the rest shows what Campus Virtual has. `refused`: this
 * browser's answers that the API didn't take, because the question was answered later somewhere else;
 * what was typed since is another matter. `elsewhere`: the questions where that other answer shows now. */
export function absorb(
  answers: Answers,
  read: CvQuizQuestion[],
  refused = new Map<number, Draft>(),
) {
  const questions = new Map(answers.questions)
  const drafts = new Map(answers.drafts)
  const waiting = new Map(answers.waiting)
  const aside = new Map(answers.aside)
  const elsewhere: number[] = []
  for (const question of read) {
    const { slot } = question
    questions.set(slot, question)
    const mine = waiting.get(slot)
    let settled = mine && settle(question, mine)
    if (settled === 'waits' && refused.get(slot) === mine?.draft) settled = 'elsewhere'
    if (mine && settled === 'waits') {
      drafts.set(slot, mine.draft)
      continue
    }
    waiting.delete(slot)
    if (mine && settled === 'elsewhere') {
      elsewhere.push(slot)
      if (!question.input?.readOnly && answered(question, mine.draft)) aside.set(slot, mine.draft)
    }
    // The same answer stays as it's typed: Moodle tidies it, under the student's cursor.
    const there = draftOf(question)
    const current = drafts.get(slot)
    if (!current || !sameAnswer(question, current, there)) drafts.set(slot, there)
  }
  return { answers: { questions, drafts, waiting, aside }, elsewhere }
}

/* ── Kept in this browser, per attempt (removed at sign-out) ─────────────────────────────── */

const PREFIX = 'campuspulse.quiz.pending.'

export type Kept = Pick<Answers, 'waiting' | 'aside'>

const bySlot = <T>(record: Record<string, T> | undefined) =>
  new Map(Object.entries(record ?? {}).map(([slot, value]) => [Number(slot), value]))

/** The kept answers from their stored text. Older versions stored only the drafts, by slot. */
export function parseKept(stored: string | null): Kept {
  try {
    const kept = JSON.parse(stored ?? '{}') as {
      waiting?: Record<string, Waiting>
      aside?: Record<string, Draft>
    }
    if (kept.waiting || kept.aside)
      return { waiting: bySlot(kept.waiting), aside: bySlot(kept.aside) }
    const drafts = bySlot(kept as Record<string, Draft>)
    return {
      waiting: new Map([...drafts].map(([slot, draft]) => [slot, { draft, typedAt: null }])),
      aside: new Map(),
    }
  } catch {
    return { waiting: new Map(), aside: new Map() }
  }
}

export function readKept(attemptId: number): Kept {
  try {
    return parseKept(localStorage.getItem(PREFIX + attemptId))
  } catch {
    return parseKept(null)
  }
}

/** Counts the sign-outs: a save still on its way must not bring the answers back for the next student. */
let era = 0

/** Keeps an attempt's answers, until the student signs out. */
export function keeper(attemptId: number) {
  const mine = era
  return ({ waiting, aside, questions }: Kept & Partial<Pick<Answers, 'questions'>>) => {
    if (mine !== era) return
    const readied = [...waiting].map(([slot, one]): [number, Waiting] => {
      const question = questions?.get(slot)
      if (!question) return [slot, one]
      const ready = { answer: answerFor(question, one), number: question.number }
      return [slot, { ...one, ready }]
    })
    try {
      if (waiting.size || aside.size)
        localStorage.setItem(
          PREFIX + attemptId,
          JSON.stringify({
            waiting: Object.fromEntries(readied),
            aside: Object.fromEntries(aside),
          }),
        )
      else localStorage.removeItem(PREFIX + attemptId)
    } catch {
      // Storage blocked: the answers live as long as the page.
    }
  }
}

/** Drops what is kept of an attempt but for these questions. */
export function forgetAttempt(attemptId: number, but: number[] = []) {
  const { waiting } = readKept(attemptId)
  keeper(attemptId)({
    waiting: new Map([...waiting].filter(([slot]) => but.includes(slot))),
    aside: new Map(),
  })
}

/** Every quiz attempt's answers kept on this device (sign-out). */
export function forgetKept() {
  era++
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(PREFIX)) localStorage.removeItem(key)
  } catch {
    // Nothing was kept.
  }
}
