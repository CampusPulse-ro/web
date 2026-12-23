import { describe, expect, it } from 'vitest'
import type { CvAssignment, CvSubmission } from '../../api/useCampusVirtualActivities'
import {
  changeableUntil,
  cleanName,
  countWords,
  fileProblems,
  handInWindow,
  setProblems,
} from './checks'

const MB = 1024 * 1024
const rules = (files: object = {}, onlineText: object | null = null) =>
  ({
    files: {
      types: ['.pdf', '.zip'],
      maxBytes: 5 * MB,
      maxFiles: 2,
      unknownTypes: false,
      ...files,
    },
    onlineText,
  }) as unknown as CvAssignment
const file = (name: string, size = MB) => ({ name, size })
const kinds = (problems: { kind: string }[]) => problems.map((problem) => problem.kind)

describe('until when work is taken', () => {
  const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T21:59:00Z`
  const window = (now: string, dueAt: string | null, cutoffAt: string | null, extension?: string) =>
    handInWindow({ dueAt, cutoffAt }, { extensionDueAt: extension ?? null }, Date.parse(now))

  it('before the due date: on time, and changeable until the cut-off', () => {
    expect(window(day(9), day(10), day(17))).toEqual({
      state: 'onTime',
      due: day(10),
      closes: day(17),
    })
    // The last moment counts.
    expect(window(day(10), day(10), day(17)).state).toBe('onTime')
  })

  it('before the due date with no cut-off: on time, and never closes', () => {
    expect(window(day(9), day(10), null)).toEqual({ state: 'onTime', due: day(10), closes: null })
    expect(window(day(9), null, null)).toEqual({ state: 'onTime', due: null, closes: null })
  })

  it('after the due date: late, until the cut-off', () => {
    expect(window(day(12), day(10), day(17))).toEqual({ state: 'late', closes: day(17) })
  })

  it('after the due date with no cut-off: late, with no end date', () => {
    expect(window(day(23), day(10), null)).toEqual({ state: 'late', closes: null })
  })

  it('after the cut-off: closed', () => {
    expect(window(day(18), day(10), day(17))).toEqual({ state: 'closed' })
    expect(window(day(18), null, day(17))).toEqual({ state: 'closed' })
  })

  it('says until when it can be changed only where there is such a date', () => {
    const until = (...dates: Parameters<typeof window>) => changeableUntil(window(...dates))
    expect(until(day(9), day(10), day(17))).toEqual({ at: day(17), onTime: false })
    expect(until(day(12), day(10), day(17))).toEqual({ at: day(17), onTime: false })
    expect(until(day(9), day(10), null)).toEqual({ at: day(10), onTime: true })
    // Late with no cut-off (the date that was promised here had passed), and closed.
    expect(until(day(23), day(10), null)).toBeNull()
    expect(until(day(18), day(10), day(17))).toBeNull()
  })

  it('an extension moves the due date, and the cut-off only when it is later', () => {
    expect(window(day(12), day(10), day(17), day(20))).toEqual({
      state: 'onTime',
      due: day(20),
      closes: day(20),
    })
    expect(window(day(16), day(10), day(17), day(14))).toEqual({ state: 'late', closes: day(17) })
    expect(window(day(21), day(10), day(17), day(20))).toEqual({ state: 'closed' })
  })
})

describe('one file', () => {
  const check = (one: { name: string; size: number }, all = [one], limits = rules()) =>
    kinds(fileProblems(one, all, limits))

  it('passes one within the limits, whatever its extension’s case', () => {
    expect(check(file('report.PDF'))).toEqual([])
  })

  it('stops the wrong type, a file too big, an empty one', () => {
    expect(check(file('report.docx'))).toEqual(['wrongType'])
    expect(check(file('noextension'))).toEqual(['wrongType'])
    expect(check(file('a.pdf', 5 * MB))).toEqual([])
    expect(check(file('a.pdf', 5 * MB + 1))).toEqual(['tooBig'])
    expect(check(file('a.pdf', 0))).toEqual(['emptyFile'])
  })

  it('takes any type and any size where the teacher sets none', () => {
    expect(check(file('a.docx', 900 * MB), undefined, rules({ types: [], maxBytes: 0 }))).toEqual(
      [],
    )
  })

  it('stops two files that Moodle would keep under one name', () => {
    const twice = [file('Lab 3 & 4.pdf'), file('Lab 3  4.pdf')]
    expect(check(twice[0], twice)).toEqual(['duplicate'])
    expect(cleanName('Ana\'s "lab" 3 & 4.pdf')).toBe('Anas lab 3  4.pdf')
  })

  it('stops two files with one name', () => {
    const twice = [file('Lab.pdf'), file('lab.PDF')]
    expect(check(twice[0], twice)).toEqual(['duplicate'])
  })
})

describe('the whole hand-in', () => {
  const nothing = { text: '', textHasEmbeddedFiles: false } as CvSubmission
  const check = (more: Partial<Parameters<typeof setProblems>[0]>) =>
    kinds(
      setProblems({
        rules: rules(),
        submission: nothing,
        added: [],
        files: [],
        filesChanged: false,
        text: null,
        textBase: null,
        statementAccepted: false,
        needsStatement: false,
        ...more,
      }),
    )
  const one = [{ name: 'a.pdf' }]

  it('passes a file, and stops nothing at all', () => {
    expect(check({ added: one, files: one, filesChanged: true })).toEqual([])
    expect(check({})).toEqual(['nothing'])
  })

  it('counts the files kept from before', () => {
    const three = [...one, { name: 'b.pdf' }, { name: 'c.pdf' }]
    expect(check({ added: one, files: three, filesChanged: true })).toEqual(['tooMany'])
  })

  it('stops taking every file out, unless there is text', () => {
    expect(check({ filesChanged: true })).toEqual(['empty'])
    expect(check({ filesChanged: true, text: 'My answer', rules: rules({}, {}) })).toEqual([])
  })

  it('uploads nothing while the accepted types are unknown', () => {
    const unknown = rules({ unknownTypes: true })
    expect(check({ rules: unknown, added: one, files: one, filesChanged: true })).toEqual([
      'typesUnknown',
    ])
  })

  it('keeps to the word limit and to text it can keep whole', () => {
    const limited = rules({}, { wordLimit: 3 })
    expect(check({ rules: limited, text: 'one two three' })).toEqual([])
    expect(check({ rules: limited, text: 'one two three four' })).toEqual(['tooManyWords'])
    const embedded = { text: 'before', textHasEmbeddedFiles: true } as CvSubmission
    expect(check({ rules: limited, submission: embedded, text: 'after' })).toEqual(['embedded'])
  })

  it('doesn’t replace a text that changed on Campus Virtual since', () => {
    const now = { text: 'From the phone', textHasEmbeddedFiles: false } as CvSubmission
    const takesText = rules({}, { wordLimit: null })
    const mine = { rules: takesText, submission: now, text: 'From the laptop' }
    expect(check({ ...mine, textBase: '' })).toEqual(['textElsewhere'])
    expect(check({ ...mine, textBase: 'From the phone' })).toEqual([])
    // Nothing to choose between: the same text, or none being written.
    expect(check({ ...mine, text: 'From the phone', textBase: '' })).toEqual(['nothing'])
    expect(check({ submission: now, textBase: '' })).toEqual(['nothing'])
    // Started before the app noted what it was started from.
    expect(check(mine)).toEqual([])
  })

  it('waits for the statement', () => {
    const ready = { added: one, files: one, filesChanged: true, needsStatement: true }
    expect(check(ready)).toEqual(['statement'])
    expect(check({ ...ready, statementAccepted: true })).toEqual([])
  })
})

// Counts and names as Moodle itself gave them on the test Moodle (api #160).
describe('words, as Moodle counts them', () => {
  it('counts what stands between spaces and long dashes', () => {
    expect(countWords('')).toBe(0)
    expect(countWords("It's a well-known fact")).toBe(4)
    expect(countWords('snake_case')).toBe(1)
    expect(countWords('see https://cv.upt.ro/mod/assign/view.php?id=84 for it')).toBe(4)
    expect(countWords('• one\n• two')).toBe(4)
    expect(countWords('before – after—that')).toBe(3)
    expect(countWords('1.5 or 1,500')).toBe(3)
    expect(countWords('Învăţare și științe')).toBe(3)
  })
})
