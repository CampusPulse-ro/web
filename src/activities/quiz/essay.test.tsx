import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import {
  saveQuizAnswers,
  type CvQuizAnswer,
  type CvQuizPage,
  type CvQuizQuestion,
} from '../../api/useCvQuizzes'
import { answerOf, cleanEssayHtml, draftOf, hasMoreFormatting } from './answers'
import { RichText } from './RichText'
import { useAttempt } from './useAttempt'

vi.mock('../../api/useCvQuizzes', async (original) => ({
  ...(await original<typeof import('../../api/useCvQuizzes')>()),
  saveQuizAnswers: vi.fn(),
  refreshQuiz: () => undefined,
}))

const PLAN =
  '<h4>Plan</h4><table><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></tbody></table><p>One <u>two</u></p>'
const essay = (text: string, format = 'editor') =>
  ({
    slot: 1,
    sequenceCheck: 1,
    savedAt: null,
    input: { kind: 'essay', readOnly: false, essay: { format, text, files: [] } },
  }) as unknown as CvQuizQuestion

describe('an essay written on Campus Virtual', () => {
  it('is kept as it is until the student changes it here', () => {
    const question = essay(PLAN)
    expect(answerOf(question, draftOf(question)).text).toBeNull()
    expect(answerOf(question, { text: '<p>Another</p>' }).text).toBe('<p>Another</p>')
    expect(answerOf(question, { text: '' }).text).toBe('')
    expect(answerOf(essay('int a;', 'monospaced'), { text: 'int a;' }).text).toBe('int a;')
  })

  it('keeps its lines and words apart in the editor', () => {
    expect(cleanEssayHtml(PLAN)).toBe('<p>Plan</p><p>a b </p><p>c </p><p>One two</p>')
    expect(cleanEssayHtml('<div>a</div><div><ul><li>b</li></ul></div>')).toBe(
      '<p>a</p><ul><li>b</li></ul>',
    )
  })

  it('says when the editor here holds less than it has', () => {
    expect(hasMoreFormatting(PLAN)).toBe(true)
    expect(hasMoreFormatting('<p><span style="color: red">a</span></p>')).toBe(true)
    // As Campus Virtual's own editors write a plain paragraph.
    expect(hasMoreFormatting('<p dir="ltr" style="text-align: left;"><b>a</b><br></p>')).toBe(false)
  })
})

describe('an essay changed back to what it was', () => {
  const attempt = { id: 7, state: 'inProgress', serverTime: '2026-12-15T10:00:00Z' }
  /** Changes the essay to X and back, 4 s apart; what was sent. `first`: what becomes of X. */
  async function there(first: (sent: CvQuizAnswer) => Promise<unknown>) {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
    const texts: unknown[] = []
    vi.mocked(saveQuizAnswers).mockImplementation((_cmid, _attempt, [answer]) => {
      texts.push(answer.text)
      return texts.length === 1
        ? (first(answer) as never)
        : Promise.resolve({ attempt, questions: [essay('<p>O</p>')] } as never)
    })
    let now!: ReturnType<typeof useAttempt>
    const start = { attempt, page: 0, nextPage: null, questions: [essay('<p>O</p>')] }
    const Attempt = () => {
      // eslint-disable-next-line react-hooks/globals -- the test's view of it
      now = useAttempt(1, start as unknown as CvQuizPage)
      return null
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(() => root.render(<Attempt />))
    for (const text of ['<p>X</p>', '<p>O</p>']) {
      act(() => now.setDraft(1, { text }))
      await act(() => vi.advanceTimersByTimeAsync(4000))
    }
    await act(() => root.unmount())
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
    return texts
  }

  it('is sent when the change may have arrived: its answer was lost', async () => {
    const lost = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await there(lost)).toEqual(['<p>X</p>', '<p>O</p>'])
  })

  it('is sent when the change did', async () => {
    const saved = ({ text }: CvQuizAnswer) =>
      Promise.resolve({ attempt, questions: [essay(text ?? '')] })
    expect(await there(saved)).toEqual(['<p>X</p>', '<p>O</p>'])
  })

  it('stays as it is when the change was refused', async () => {
    const refused = () =>
      Promise.reject(new ApiError(400, { type: 'campus-virtual-invalid-input' }))
    expect(await there(refused)).toEqual(['<p>X</p>', null])
  })
})

describe('the essay editor', () => {
  afterEach(() => {
    document.body.replaceChildren()
    vi.unstubAllGlobals()
  })

  it('changes nothing for a student who only passes through it', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    document.execCommand = () => true
    document.queryCommandState = () => false
    const onChange = vi.fn()
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(() =>
      root.render(
        <RichText value={PLAN} onChange={onChange} label="Answer" disabled={false} lines={5} />,
      ),
    )
    const box = document.querySelector<HTMLElement>('[role=textbox]')!
    act(() => box.focus())
    act(() => box.blur())
    expect(onChange).not.toHaveBeenCalled()
    act(() => {
      box.append('!')
      box.dispatchEvent(new InputEvent('input', { bubbles: true }))
    })
    expect(onChange).toHaveBeenCalledOnce()
    act(() => root.unmount())
  })
})
