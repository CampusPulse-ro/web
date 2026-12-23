import { afterEach, describe, expect, it } from 'vitest'
import { staging } from '../activities/assign/staging'
import { setDraft } from '../activities/forum/drafts'
import { clearRunningQuiz, setRunningQuiz } from '../activities/quiz/running'
import { keepAnswers } from '../activities/questionnaire/kept'
import { queryClient } from '../api/queryClient'
import type { CvQuestionnairePage } from '../api/useCvQuestionnaires'
import { writeDraft } from '../messages/drafts'
import { forgetAccount } from './onDevice'
import { unsentWork } from './unsent'

afterEach(async () => {
  setDraft('reply:1', null)
  queryClient.clear()
  await forgetAccount()
})

describe('what a sign-out would lose', () => {
  it('is nothing on a page with nothing started', async () => {
    writeDraft('dm:3', '  ')
    expect(await unsentWork()).toBeNull()
  })

  it('names the assignment, the quizzes and how many messages', async () => {
    queryClient.setQueryData(['campusVirtual', 'assignments', null], [{ cmid: 84, name: 'Lab 4' }])
    staging.add(84, [new File(['x'], 'lab.c')])
    staging.text(85, 'A text', '')
    const running = { attemptId: 1, endsAt: null, offset: 0, timed: false, grace: false }
    setRunningQuiz({ ...running, cmid: 90, name: 'Quiz 2' })
    setRunningQuiz({ ...running, cmid: 91, name: 'Quiz 3' })
    localStorage.setItem(
      'campuspulse.outbox.dm:3',
      JSON.stringify({ to: { ref: 'dm:3' }, list: [{ id: 'a', state: 'failed', text: 'Hi' }] }),
    )
    writeDraft('dm:4', 'See you')
    keepAnswers(203, {
      name: 'Course evaluation',
      page: {} as CvQuestionnairePage,
      drafts: {},
      before: null,
    })
    setDraft('reply:1', { subject: '', message: 'I think', files: [] })
    expect(await unsentWork()).toEqual({
      quizzes: ['Quiz 2', 'Quiz 3'],
      handIns: ['Lab 4', null],
      questionnaires: ['Course evaluation'],
      messages: 1,
      drafts: 2,
    })
    clearRunningQuiz(90)
    clearRunningQuiz(91)
    expect((await unsentWork())?.quizzes).toEqual([])
  })

  it('leaves out a text that is Campus Virtual’s again', async () => {
    staging.text(84, 'Changed', 'As handed in')
    expect((await unsentWork())?.handIns).toEqual([null])
    staging.text(84, 'As handed in', 'As handed in')
    expect(await unsentWork()).toBeNull()
  })
})
