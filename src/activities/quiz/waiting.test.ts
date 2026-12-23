import { describe, expect, it } from 'vitest'
import type { CvQuizQuestion } from '../../api/useCvQuizzes'
import { absorb, parseKept, sameAnswer, settle, type Answers, type Waiting } from './waiting'

/** A short-answer question as Campus Virtual has it. */
const question = (text: string, more: object = {}) =>
  ({
    slot: 1,
    state: text ? 'answered' : 'notAnswered',
    sequenceCheck: 1,
    savedAt: null,
    input: { kind: 'text', readOnly: false, text, unit: null },
    ...more,
  }) as unknown as CvQuizQuestion

const typed = (text: string, typedAt: string | null = '2026-12-15T10:00:00.000Z'): Waiting => ({
  draft: { text, unit: null },
  typedAt,
})

describe('an answer waiting in this browser, when its question is read', () => {
  it('waits on, whatever is there: which one was given last is for the API to say', () => {
    expect(settle(question('old'), typed('laptop'))).toBe('waits')
  })

  it('has nothing left to send once Campus Virtual has it', () => {
    expect(settle(question('laptop'), typed(' laptop '))).toBe('done')
  })

  it('gives way when the question was closed on another device', () => {
    const closed = (text: string) =>
      question(text, { input: { kind: 'text', readOnly: true, text, unit: null } })
    expect(settle(closed('old'), typed('laptop'))).toBe('elsewhere')
    expect(settle(closed('laptop'), typed('laptop'))).toBe('done')
  })

  it('kept by an older version, which had no time, only fills a question nobody answered', () => {
    expect(settle(question('phone'), typed('laptop', null))).toBe('elsewhere')
    expect(settle(question(''), typed('laptop', null))).toBe('waits')
  })

  it('still sends new formatting of an essay whose words are the same', () => {
    const essay = question('x', {
      input: {
        kind: 'essay',
        readOnly: false,
        essay: { format: 'editor', text: '<p>One word</p>', files: [] },
      },
    })
    expect(settle(essay, { ...typed(''), draft: { text: '<p>One <b>word</b></p>' } })).toBe('waits')
  })
})

it('a blank with a space after its word is the same answer', () => {
  const gaps = question('', { input: { kind: 'gaps', readOnly: false, gaps: [] } })
  expect(sameAnswer(gaps, { parts: { p1: ['red '] } }, { parts: { p1: ['red'] } })).toBe(true)
  expect(sameAnswer(gaps, { parts: { p1: ['red'] } }, { parts: { p1: ['red fox'] } })).toBe(false)
})

describe('a page read again', () => {
  const answers = (waiting: Waiting): Answers => ({
    questions: new Map(),
    drafts: new Map([[1, waiting.draft]]),
    waiting: new Map([[1, waiting]]),
    aside: new Map(),
  })

  it('shows the answer given later somewhere else, says where, and puts the one from here aside', () => {
    const mine = typed('laptop')
    const refused = new Map([[1, mine.draft]])
    const { answers: after, elsewhere } = absorb(answers(mine), [question('phone')], refused)
    expect(elsewhere).toEqual([1])
    expect(after.drafts.get(1)?.text).toBe('phone')
    expect(after.waiting.size).toBe(0)
    expect(after.aside.get(1)?.text).toBe('laptop')
  })

  it('goes on with what was typed since the refused answer', () => {
    const refused = new Map([[1, typed('laptop').draft]])
    const mine = answers(typed('laptop, and more'))
    const { answers: after, elsewhere } = absorb(mine, [question('phone')], refused)
    expect([elsewhere, after.drafts.get(1)?.text]).toEqual([[], 'laptop, and more'])
    expect(after.waiting.size).toBe(1)
  })

  it("leaves what is being typed alone when it's the same", () => {
    const { answers: after } = absorb(answers(typed('laptop ')), [question('laptop')])
    expect(after.drafts.get(1)?.text).toBe('laptop ')
    expect(after.waiting.size).toBe(0)
  })
})

describe('the answers kept in this browser', () => {
  it('are read back as they were kept, and from older versions without a time', () => {
    const mine = typed('laptop')
    const kept = parseKept(JSON.stringify({ waiting: { 3: mine }, aside: { 4: { text: 'mine' } } }))
    expect(kept.waiting.get(3)).toEqual(mine)
    expect(kept.aside.get(4)).toEqual({ text: 'mine' })
    expect(parseKept('{"3":{"text":"laptop"}}').waiting.get(3)).toEqual({
      draft: { text: 'laptop' },
      typedAt: null,
    })
  })

  it('are none when there is nothing, or nothing readable', () => {
    expect(parseKept(null).waiting.size).toBe(0)
    expect(parseKept('{"3":').waiting.size).toBe(0)
  })
})
