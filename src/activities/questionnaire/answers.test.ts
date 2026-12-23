import { expect, it } from 'vitest'
import type { CvQuestionnaireQuestion } from '../../api/useCvQuestionnaires'
import { answersOf, draftsOf } from './answers'

const essay = (id: number, value: string | null) =>
  ({
    id,
    kind: 'essay',
    options: [],
    rows: [],
    columns: [],
    answer: value === null ? null : { questionId: id, value },
  }) as unknown as CvQuestionnaireQuestion

const CODE = 'Use List<int> here.\n\nif (a < b && c > d) return;'

it('shows an essay as it was written, and sends an untouched one back exactly so', () => {
  const page = [essay(1, CODE)]
  const drafts = draftsOf(page)
  expect(drafts[1].value).toBe(CODE)
  expect(answersOf(page, drafts)).toEqual([{ questionId: 1, value: CODE }])
})

it('leaves an emptied one out, which clears it, and keeps the others', () => {
  const page = [essay(1, 'Cleared'), essay(2, CODE), essay(3, null)]
  const drafts = { ...draftsOf(page), 1: { value: '' } }
  expect(answersOf(page, drafts)).toEqual([{ questionId: 2, value: CODE }])
})
