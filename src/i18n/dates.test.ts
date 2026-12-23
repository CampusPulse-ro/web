import { describe, expect, it } from 'vitest'
import { hookIn } from '../test/hook'
import { useDueLabel, useRelativeDue } from './due'
import {
  campusDate,
  campusInstant,
  campusTime,
  daysBetween,
  isoWeekday,
  useDateTimeFormat,
} from './format'

const at = (iso: string) => Date.parse(iso)
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('campus time, on a device in another zone', () => {
  it('reads and writes the campus clock', () => {
    // 22:30 UTC is already the next day in Timișoara.
    expect(campusDate(at('2026-12-15T22:30:00Z'))).toBe('2026-12-16')
    expect(campusTime(at('2026-12-15T22:30:00Z'))).toBe('00:30')
    expect(campusInstant('2026-12-16', '00:30')?.toISOString()).toBe('2026-12-15T22:30:00.000Z')
    expect(campusInstant('2026-07-01', '18:00')?.toISOString()).toBe('2026-07-01T15:00:00.000Z')
  })

  it('lands on the right side of the clock changes', () => {
    expect(campusInstant('2026-03-29', '02:59')?.toISOString()).toBe('2026-03-29T00:59:00.000Z')
    expect(campusInstant('2026-03-29', '04:00')?.toISOString()).toBe('2026-03-29T01:00:00.000Z')
    expect(campusInstant('2026-10-25', '05:00')?.toISOString()).toBe('2026-10-25T03:00:00.000Z')
  })

  it('answers null for what is not a date or a time', () => {
    expect(campusInstant('15.12.2026', '18:00')).toBeNull()
    expect(campusInstant('2026-12-15', '6pm')).toBeNull()
  })

  it('counts days and weekdays', () => {
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2)
    expect(daysBetween('2027-01-01', '2026-12-31')).toBe(-1)
    expect(isoWeekday('2026-12-21')).toBe(1)
    expect(isoWeekday('2026-12-27')).toBe(7)
  })
})

describe('dates in words', () => {
  it('shows a bad date as a dash, not an error', async () => {
    const { date } = await hookIn('en', useDateTimeFormat)
    expect(date(NaN)).toBe('—')
  })

  it('writes a range the way each language does', async () => {
    const options = { day: 'numeric', month: 'long' } as const
    const [from, to, next] = ['2026-12-07', '2026-12-11', '2027-01-03'].map((d) =>
      at(`${d}T10:00:00Z`),
    )
    const en = await hookIn('en', useDateTimeFormat)
    expect(en.range(from, to, options).replace(/\s/g, ' ')).toMatch(/^7 ?– ?11 December$/)
    const ro = await hookIn('ro', useDateTimeFormat)
    expect(ro.range(from, to, options).replace(/\s/g, ' ')).toMatch(/^7 ?[–-] ?11 decembrie$/)
    expect(ro.range(from, next, options)).toMatch(/7 decembrie.*3 ianuarie/)
  })
})

describe('when something is due', () => {
  const now = at('2026-12-15T12:00:00Z') // a Tuesday, 14:00 on campus

  it('says how long is left, and how late it is', async () => {
    const en = await hookIn('en', useRelativeDue)
    expect(en(now + 20_000, now)).toBe('in 1 min')
    expect(en(now + 3 * HOUR, now)).toBe('in 3 h')
    expect(en(now + 47 * HOUR, now)).toBe('in 47 h')
    expect(en(now + 2 * DAY, now)).toBe('in 2 days')
    expect(en(now - 5 * MIN, now)).toBe('5 min late')
    expect(en(now - 9 * DAY, now)).toBe('9 days late')
  })

  it('has Romanian’s three plurals', async () => {
    const ro = await hookIn('ro', useRelativeDue)
    expect(ro(now + 2 * DAY, now)).toBe('în 2 zile')
    expect(ro(now + 19 * DAY, now)).toBe('în 19 zile')
    expect(ro(now + 20 * DAY, now)).toBe('în 20 de zile')
    expect(ro(now + 101 * DAY, now)).toBe('în 101 zile')
    expect(ro(now - 9 * DAY, now)).toBe('cu 9 zile întârziere')
    expect(ro(now - 30 * DAY, now)).toBe('cu 30 de zile întârziere')
  })

  it('names near days, then the date, then the year', async () => {
    const en = await hookIn('en', useDueLabel)
    expect(en(at('2026-12-15T21:59:00Z'), now)).toBe('Today, 23:59')
    expect(en(at('2026-12-15T22:00:00Z'), now)).toBe('Tomorrow, 00:00')
    expect(en(at('2026-12-14T10:00:00Z'), now)).toBe('Yesterday, 12:00')
    expect(en(at('2026-12-17T09:00:00Z'), now)).toBe('Thu, 11:00')
    expect(en(at('2026-12-17T09:00:00Z'), now, { dated: true })).toBe('Thu 17 Dec, 11:00')
    // In the middle of a sentence; a weekday keeps its capital.
    expect(en(at('2026-12-15T22:00:00Z'), now, { inside: true })).toBe('tomorrow, 00:00')
    expect(en(at('2026-12-17T09:00:00Z'), now, { inside: true })).toBe('Thu, 11:00')
    expect(en(at('2026-12-29T21:59:00Z'), now)).toBe('Tue 29 Dec, 23:59')
    expect(en(at('2027-01-04T21:59:00Z'), now)).toMatch(/^Mon,? 4 Jan 2027, 23:59$/)
    const ro = await hookIn('ro', useDueLabel)
    expect(ro(at('2026-12-15T21:59:00Z'), now)).toBe('Azi, 23:59')
    expect(ro(at('2026-12-16T10:00:00Z'), now)).toBe('Mâine, 12:00')
  })
})
