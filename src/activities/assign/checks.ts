import type { CvAssignment, CvSubmission } from '../../api/useCampusVirtualActivities'
import { extensionOf } from './files'

/**
 * The checks a hand-in must pass before anything is sent (spec 05 §5.4, `assign.ts`): Moodle's web
 * service checks none of types, count or size, so CampusPulse does, and the API checks again.
 */
export type FileProblem =
  | { kind: 'wrongType'; types: string[] }
  | { kind: 'tooBig'; max: number }
  | { kind: 'emptyFile' }
  | { kind: 'duplicate' }

export type SetProblem =
  | { kind: 'typesUnknown' }
  | { kind: 'tooMany'; count: number; max: number }
  | { kind: 'nothing' }
  /** Every file taken out and no text: Campus Virtual can't keep an empty submission. */
  | { kind: 'empty' }
  | { kind: 'tooManyWords'; words: number; limit: number }
  | { kind: 'embedded' }
  /** Campus Virtual has another text than the one the student started from. */
  | { kind: 'textElsewhere' }
  | { kind: 'statement' }

/** Whether Campus Virtual takes work for an assignment now, and until when. */
export type HandInWindow =
  /** `closes`: nothing is taken after it (null: never closes). `due`: late after it. */
  | { state: 'onTime'; due: string | null; closes: string | null }
  | { state: 'late'; closes: string | null }
  | { state: 'closed' }

/**
 * By Moodle's own rule (`assign::submissions_open`): only a cut-off date closes an assignment, and
 * an extension past it moves it. After the due date alone work is taken with no end, marked late,
 * and what was handed in can still be changed.
 */
export function handInWindow(
  { dueAt, cutoffAt }: Pick<CvAssignment, 'dueAt' | 'cutoffAt'>,
  { extensionDueAt }: Pick<CvSubmission, 'extensionDueAt'>,
  now: number,
): HandInWindow {
  const later = (a: string | null, b: string | null) =>
    a !== null && (b === null || Date.parse(a) >= Date.parse(b)) ? a : b
  const closes = cutoffAt && later(cutoffAt, extensionDueAt)
  if (closes !== null && now > Date.parse(closes)) return { state: 'closed' }
  const due = dueAt && later(dueAt, extensionDueAt)
  return due !== null && now > Date.parse(due)
    ? { state: 'late', closes }
    : { state: 'onTime', due, closes }
}

/** Until when what is handed in can be changed, as far as there is a date to say: while work is
 * taken at all, or (with no cut-off) while a change still counts as on time. */
export function changeableUntil(taken: HandInWindow): { at: string; onTime: boolean } | null {
  if (taken.state === 'closed') return null
  if (taken.closes) return { at: taken.closes, onTime: false }
  return taken.state === 'onTime' && taken.due ? { at: taken.due, onTime: true } : null
}

/** Words as Moodle counts them: what stands between spaces and long dashes, a link or a bullet too. */
export function countWords(text: string): number {
  return text.split(/[\p{Z}\p{Cc}–—]+/u).filter(Boolean).length
}

/** A file's name as Moodle keeps it: it drops these characters ("Lab 3 & 4.pdf" has none after it). */
export function cleanName(name: string): string {
  return name.replace(/[\p{Cc}&<>"`|':\\/]/gu, '')
}

/** One staged file's problems against the assignment's limits. */
export function fileProblems(
  file: { name: string; size: number },
  all: { name: string }[],
  rules: CvAssignment,
): FileProblem[] {
  const limits = rules.files
  if (!limits) return []
  const problems: FileProblem[] = []
  if (limits.types.length > 0 && !limits.types.includes(extensionOf(file.name)))
    problems.push({ kind: 'wrongType', types: limits.types })
  if (file.size === 0) problems.push({ kind: 'emptyFile' })
  else if (limits.maxBytes > 0 && file.size > limits.maxBytes)
    problems.push({ kind: 'tooBig', max: limits.maxBytes })
  const kept = (name: string) => cleanName(name).toLowerCase()
  if (all.filter((other) => kept(other.name) === kept(file.name)).length > 1)
    problems.push({ kind: 'duplicate' })
  return problems
}

/**
 * What stops the whole hand-in, beyond the files' own problems: unknown types (nothing is
 * uploaded), too many files (the kept ones count), nothing to send, nothing left, the word limit,
 * text with images added on Campus Virtual, a text that changed there since this one was started
 * (handing in would replace it unseen), the statement not accepted.
 */
export function setProblems({
  rules,
  submission,
  added,
  files,
  filesChanged,
  text,
  textBase,
  statementAccepted,
  needsStatement,
}: {
  rules: CvAssignment
  submission: CvSubmission
  /** The new files. */
  added: { name: string }[]
  /** Every file Campus Virtual would have after the save: the kept ones, then the new ones. */
  files: { name: string }[]
  /** Files were added or taken out (the save sends the file set). */
  filesChanged: boolean
  /** The edited online text, or null when it isn't being changed. */
  text: string | null
  /** The text Campus Virtual had when that one was started (null: not known). */
  textBase: string | null
  statementAccepted: boolean
  needsStatement: boolean
}): SetProblem[] {
  const problems: SetProblem[] = []
  if (rules.files && added.length > 0 && rules.files.unknownTypes)
    problems.push({ kind: 'typesUnknown' })
  if (rules.files && filesChanged && files.length > rules.files.maxFiles)
    problems.push({ kind: 'tooMany', count: files.length, max: rules.files.maxFiles })
  if (!filesChanged && (text === null || text === submission.text))
    problems.push({ kind: 'nothing' })
  else if (filesChanged && files.length === 0 && !(text ?? submission.text).trim())
    problems.push({ kind: 'empty' })
  if (text !== null && rules.onlineText) {
    if (textBase !== null && textBase !== submission.text && text !== submission.text)
      problems.push({ kind: 'textElsewhere' })
    const words = countWords(text)
    const limit = rules.onlineText.wordLimit
    if (limit !== null && words > limit) problems.push({ kind: 'tooManyWords', words, limit })
    if (submission.textHasEmbeddedFiles && text !== submission.text)
      problems.push({ kind: 'embedded' })
  }
  if (needsStatement && !statementAccepted) problems.push({ kind: 'statement' })
  return problems
}
