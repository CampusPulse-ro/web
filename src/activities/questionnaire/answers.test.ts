import { expect, it } from 'vitest'
import type { CvQuestionnaireQuestion } from '../../api/useCvQuestionnaires'
import { answersOf, draftsOf, losesFormatting } from './answers'

const essay = (id: number, value: string | null) =>
  ({
    id,
    kind: 'essay',
    answerHasFormatting: false,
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

it('says that formatting goes only when the answer is changed, not when it is as it was or cleared', () => {
  const question = { ...essay(1, 'Bold words'), answerHasFormatting: true }
  const { 1: untouched } = draftsOf([question])
  expect(losesFormatting(question, untouched)).toBe(false)
  expect(losesFormatting(question, { value: 'Bold words!' })).toBe(true)
  expect(losesFormatting(question, { value: '' })).toBe(false)
  expect(losesFormatting(essay(1, 'Plain'), { value: 'Changed' })).toBe(false)
})
