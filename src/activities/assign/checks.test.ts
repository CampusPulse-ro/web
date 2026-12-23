import { describe, expect, it } from 'vitest'
import type { CvAssignment, CvSubmission } from '../../api/useCampusVirtualActivities'
import { countWords, fileProblems, setProblems } from './checks'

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

  it('waits for the statement', () => {
    const ready = { added: one, files: one, filesChanged: true, needsStatement: true }
    expect(check(ready)).toEqual(['statement'])
    expect(check({ ...ready, statementAccepted: true })).toEqual([])
  })
})

describe('words, as Moodle counts them', () => {
  it('joins at apostrophes and dashes, splits at underscores, keeps numbers whole', () => {
    expect(countWords('')).toBe(0)
    expect(countWords("It's a well-known fact")).toBe(4)
    expect(countWords('snake_case')).toBe(2)
    expect(countWords('1.5 or 1,500')).toBe(3)
    expect(countWords('Învăţare și științe')).toBe(3)
  })
})
