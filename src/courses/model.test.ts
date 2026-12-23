import { describe, expect, it } from 'vitest'
import { fileTypeOf, isThisWeekName, rangeOfName, weekOfName } from './model'

describe('a section’s week, from its name', () => {
  it('reads a week’s number in both languages', () => {
    expect(weekOfName('Week 3')).toBe(3)
    expect(weekOfName('Săptămâna 12: grafuri')).toBe(12)
    expect(weekOfName('Sapt. 4')).toBe(4)
    expect(weekOfName('S7')).toBe(7)
    expect(weekOfName('Laborator 3')).toBeNull()
    expect(weekOfName('Tests 2026')).toBeNull()
  })

  it('reads the dates it names', () => {
    const range = (name: string) => {
      const found = rangeOfName(name)
      return (
        found &&
        [found.from, found.to].map((d) => `${d.day}.${d.month}${d.year ? `.${d.year}` : ''}`)
      )
    }
    expect(range('1 martie - 7 martie')).toEqual(['1.3', '7.3'])
    expect(range('1-7 March')).toEqual(['1.3', '7.3'])
    expect(range('March 1 – March 7')).toEqual(['1.3', '7.3'])
    expect(range('01.03-07.03')).toEqual(['1.3', '7.3'])
    expect(range('29 Dec - 4 Jan 2027')).toEqual(['29.12', '4.1.2027'])
    expect(range('28.12.2026 - 03.01.2027')).toEqual(['28.12.2026', '3.1.2027'])
    expect(range('Lucrarea 1-7')).toBeNull()
    expect(range('45.13-50.14')).toBeNull()
  })

  it('knows this week by its number or its dates', () => {
    const week = { week: 13, monday: '2026-12-21', sunday: '2026-12-27' }
    expect(isThisWeekName('Week 13', week)).toBe(true)
    expect(isThisWeekName('Week 12', week)).toBe(false)
    expect(isThisWeekName('21 - 27 decembrie', week)).toBe(true)
    expect(isThisWeekName('14 - 20 decembrie', week)).toBe(false)
    expect(isThisWeekName('21.12.2025 - 27.12.2025', week)).toBe(false)
    // More than two weeks is a chapter or a semester, not a week.
    expect(isThisWeekName('1 octombrie - 31 decembrie', week)).toBe(false)
  })

  it('follows a week into January', () => {
    const name = '28 Dec - 3 Jan'
    const week = (monday: string, sunday: string) => ({ week: null, monday, sunday })
    expect(isThisWeekName(name, week('2026-12-28', '2027-01-03'))).toBe(true)
    expect(isThisWeekName(name, week('2027-01-04', '2027-01-10'))).toBe(false)
  })
})

describe('what a file is', () => {
  it('goes by the extension, then by the type', () => {
    expect(fileTypeOf('Curs 1.PDF')).toBe('pdf')
    expect(fileTypeOf('main.vhd')).toBe('code')
    expect(fileTypeOf('photo', 'image/png')).toBe('image')
    expect(fileTypeOf('notes.xlsx', 'application/octet-stream')).toBe('sheet')
    expect(fileTypeOf('unknown.bin', 'application/octet-stream')).toBe('file')
  })
})
