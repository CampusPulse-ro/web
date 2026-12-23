/**
 * A questionnaire page's answers while the student fills it in, and what the API is sent for them
 * (api #105: each kind takes only its own fields, and a question left out is saved as unanswered).
 * No React here.
 */
import type { CvQuestionnaireAnswer, CvQuestionnaireQuestion } from '../../api/useCvQuestionnaires'

/** One question's answer as the controls hold it. */
export interface Draft {
  /** The option chosen (yes/no, one choice, a list), or the text, number, date, slider value. */
  value?: string
  /** The options ticked (several choices). */
  values?: string[]
  /** A rating: row id → the column's value. */
  rows?: Record<string, string>
  /** The text of an "other" option. */
  other?: string
}

export type Drafts = Record<number, Draft>

/** What the page already holds (saved before, or a slider's starting value). */
export function draftsOf(questions: CvQuestionnaireQuestion[]): Drafts {
  const drafts: Drafts = {}
  for (const question of questions) {
    if (question.id === null || !question.answer) continue
    const answer = question.answer
    drafts[question.id] = {
      // Plain text, an essay's too: `List<int>` in it is what the student wrote, not a tag.
      value: answer.value ?? undefined,
      values: answer.values ?? undefined,
      rows: answer.rows ?? undefined,
      other: answer.other ?? undefined,
    }
  }
  return drafts
}

/** The answers to send: each question's own fields, nothing for an unanswered one. */
export function answersOf(questions: CvQuestionnaireQuestion[], drafts: Drafts) {
  const answers: CvQuestionnaireAnswer[] = []
  for (const question of questions) {
    if (question.id === null) continue
    const draft = drafts[question.id]
    if (!draft) continue
    const questionId = question.id
    switch (question.kind) {
      case 'yesNo':
      case 'oneChoice':
      case 'dropdown': {
        if (!draft.value) break
        const chosen = question.options.find((option) => option.value === draft.value)
        answers.push({
          questionId,
          value: draft.value,
          ...(chosen?.other ? { other: draft.other ?? '' } : {}),
        })
        break
      }
      case 'severalChoices': {
        const values = draft.values ?? []
        if (values.length === 0) break
        const other = question.options.some(
          (option) => option.other && values.includes(option.value),
        )
        answers.push({ questionId, values, ...(other ? { other: draft.other ?? '' } : {}) })
        break
      }
      case 'rate':
        if (draft.rows && Object.keys(draft.rows).length > 0)
          answers.push({ questionId, rows: draft.rows })
        break
      case 'text':
      case 'essay':
      case 'number':
      case 'date':
      case 'slider':
        if (draft.value?.trim()) answers.push({ questionId, value: draft.value })
        break
      case 'label':
        break
    }
  }
  return answers
}

/** Whether saving the answer takes away the formatting it has on Campus Virtual: the app writes plain
 * text, and only an answer sent back as it was read keeps it. */
export const losesFormatting = (question: CvQuestionnaireQuestion, draft: Draft | undefined) =>
  question.answerHasFormatting &&
  !!draft?.value?.trim() &&
  draft.value !== (question.answer?.value ?? '')

/** Whether a question has an answer the student gave (for "Answer this question" before Next). */
export function isAnswered(question: CvQuestionnaireQuestion, draft: Draft | undefined): boolean {
  if (!draft) return false
  switch (question.kind) {
    case 'severalChoices':
      return (draft.values?.length ?? 0) > 0
    case 'rate':
      // As the API counts it: a row rated (Moodle itself may ask for every row, and says so).
      return Object.keys(draft.rows ?? {}).length > 0
    case 'label':
      return true
    default:
      return !!draft.value?.trim()
  }
}
