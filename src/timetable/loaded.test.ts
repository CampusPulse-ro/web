import { describe, expect, it } from 'vitest'
import { importedAt, toPickAgain } from './loaded'

const block = (from: string, to: string, more = {}) => ({ from, to, ...more })
const dsa = { subjectId: 'a', name: 'Distributed systems and algorithms', shortName: 'DSA' }

describe('what the timetable says of where it comes from', () => {
  const blocks = [
    block('2026-11-23', '2026-12-20', { importedAt: '2026-10-03T08:00:00Z', pickTimeAgain: [dsa] }),
    block('2026-12-21', '2027-01-17', { importedAt: '2026-12-01T08:00:00Z', pickTimeAgain: [dsa] }),
  ]
  it('is when the workbook of that day was loaded', () => {
    expect(importedAt(blocks, '2026-12-20')).toBe('2026-10-03T08:00:00Z')
    expect(importedAt(blocks, '2026-12-21')).toBe('2026-12-01T08:00:00Z')
    expect(importedAt(blocks, '2027-02-01')).toBeNull()
  })
  it('is nothing in a copy from an older API', () => {
    const old = [block('2026-11-23', '2026-12-20')]
    expect([importedAt(old, '2026-12-01'), toPickAgain(old)]).toEqual([null, []])
  })
  it('names a subject once', () => expect(toPickAgain(blocks)).toEqual([dsa]))
})
