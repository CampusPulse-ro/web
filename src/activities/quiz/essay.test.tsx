import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CvQuizQuestion } from '../../api/useCvQuizzes'
import { answerOf, cleanEssayHtml, draftOf, hasMoreFormatting } from './answers'
import { RichText } from './RichText'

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
