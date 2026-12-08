/** A feedback page's answers while the student fills it in, and what the API is sent for them. */
import type { CvFeedbackAnswer, CvFeedbackItem } from '../../api/useCvFeedbacks'

/** One item's answer as the controls hold it. */
export interface Draft {
  value?: string
  values?: string[]
}

export type Problem = 'required' | 'answer' | 'tooLong'

/** The items that take an answer from the student. */
export const answerable = (item: CvFeedbackItem) => item.kind !== 'label' && item.kind !== 'info'

export function draftsOf(items: CvFeedbackItem[]): Record<number, Draft> {
  const drafts: Record<number, Draft> = {}
  for (const item of items)
    if (answerable(item) && item.answer)
      drafts[item.id] = {
        value: item.answer.value ?? undefined,
        values: item.answer.values ?? undefined,
      }
  return drafts
}

/** What the API is sent: `{ itemId, value }` or `{ itemId, values }`, nothing for an empty one. */
export function answersOf(items: CvFeedbackItem[], drafts: Record<number, Draft>) {
  const answers: CvFeedbackAnswer[] = []
  for (const item of items) {
    if (!answerable(item)) continue
    const draft = drafts[item.id]
    if (item.kind === 'severalChoices') {
      if (draft?.values?.length) answers.push({ itemId: item.id, values: draft.values })
    } else if (draft?.value?.trim()) answers.push({ itemId: item.id, value: draft.value })
  }
  return answers
}

export function isAnswered(item: CvFeedbackItem, draft: Draft | undefined) {
  if (item.kind === 'severalChoices') return (draft?.values?.length ?? 0) > 0
  return !!draft?.value?.trim()
}
