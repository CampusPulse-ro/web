import { describe, expect, it } from 'vitest'
import type { Occurrence, Semester } from './api'
import { addDays, blocksCovering, mondayOf, stepWeekday, weekdayIndex } from './dates'
import {
  breaksOf,
  dayOffOf,
  dayStateOf,
  gridHours,
  lanesOf,
  phaseOf,
  subjectLooks,
  toClasses,
  weekOf,
  isOnline,
} from './model'

const occurrence = (date: string, from: string, to: string, subject = 'DSA') =>
  ({
    date,
    startsAt: `${from}:00`,
    endsAt: `${to}:00`,
    subject,
    shortName: subject,
    subjectId: `subject-${subject}`,
    slotId: `${subject}-${from}`.padEnd(8, '0'),
    kinds: ['course'],
  }) as unknown as Occurrence

const name = (en: string) => ({ en, ro: en }) as never
const semester = {
  weeks: [
    { number: 12, startsOn: '2026-12-14' },
    { number: 13, startsOn: '2026-12-21' },
    { number: 14, startsOn: '2027-01-11' },
  ],
  nonTeachingDays: [{ date: '2026-12-25', reason: name('Christmas') }],
  breaks: [{ from: '2026-12-28', to: '2027-01-10', name: name('Winter break') }],
} as unknown as Semester

describe('dates', () => {
  it('never moves a day with the device’s zone', () => {
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(weekdayIndex('2026-12-21')).toBe(0)
    expect(mondayOf('2026-12-27')).toBe('2026-12-21')
  })

  it('steps over weekends', () => {
    expect(stepWeekday('2026-12-18', 1)).toBe('2026-12-21')
    expect(stepWeekday('2026-12-21', -1)).toBe('2026-12-18')
  })

  it('asks for the same four-week blocks from any day in them', () => {
    const [block] = blocksCovering('2026-12-21', '2026-12-21')
    expect(weekdayIndex(block)).toBe(0)
    expect(blocksCovering(block, addDays(block, 27))).toEqual([block])
    expect(blocksCovering(block, addDays(block, 28))).toEqual([block, addDays(block, 28)])
  })
})

describe('the semester', () => {
  it('knows the teaching week, and none in a break', () => {
    expect(weekOf(semester, '2026-12-27')).toBe(13)
    expect(weekOf(semester, '2026-12-30')).toBeNull()
    expect(weekOf(null, '2026-12-27')).toBeNull()
  })

  it('says why a day is off', () => {
    expect(dayOffOf(semester, '2026-12-25')).toMatchObject({ kind: 'holiday' })
    expect(dayOffOf(semester, '2026-12-28')).toMatchObject({
      kind: 'break',
      resumesOn: '2027-01-11',
    })
    expect(dayOffOf(semester, '2026-12-24')).toBeNull()
  })
})

describe('what Today says', () => {
  const day = '2026-12-22'
  const classes = toClasses([
    occurrence('2027-01-11', '08:00', '10:00', 'HCI'),
    occurrence(day, '12:00', '14:00', 'STQ'),
    occurrence(day, '08:00', '10:00'),
  ])
  const state = (minutes: number, date = day) => dayStateOf(classes, semester, { date, minutes })

  it('follows the day', () => {
    expect(state(6 * 60)).toMatchObject({ kind: 'later', until: 120 })
    expect(state(8 * 60 - 15)).toMatchObject({ kind: 'soon', until: 15, first: true })
    expect(state(9 * 60)).toMatchObject({ kind: 'now', left: 60, progress: 0.5 })
    expect(state(10 * 60)).toMatchObject({ kind: 'break', until: 120, since: 600 })
    expect(state(11 * 60 + 50)).toMatchObject({ kind: 'soon', first: false })
  })

  it('names the next class across a holiday and a break', () => {
    const done = state(15 * 60)
    expect(done).toMatchObject({ kind: 'done', count: 2, next: { date: '2027-01-11' } })
    expect(done.kind === 'done' && done.holidays.map((h) => h.date)).toEqual(['2026-12-25'])
    expect(state(600, '2026-12-25')).toMatchObject({ kind: 'off', why: 'holiday' })
    expect(state(600, '2026-12-26')).toMatchObject({ kind: 'off', why: 'weekend' })
    expect(state(600, '2026-12-23')).toMatchObject({ kind: 'off', why: 'none' })
  })

  it('ends a class on the minute', () => {
    const [first] = classes
    expect(phaseOf(first, { date: day, minutes: 600 })).toBe('past')
    expect(phaseOf(first, { date: day, minutes: 599 })).toBe('now')
    expect(phaseOf(first, { date: day, minutes: 480 })).toBe('now')
  })
})

describe('what Today says when classes overlap', () => {
  const day = (...list: [subject: string, from: string, to: string][]) =>
    toClasses(list.map(([subject, from, to]) => occurrence('2026-12-15', from, to, subject)))
  const at = (list: ReturnType<typeof day>, minutes: number) => {
    const state = dayStateOf(list, semester, { date: '2026-12-15', minutes })
    const named = (cls: { o: { shortName: string | null } } | null) => cls?.o.shortName ?? null
    return [
      state.kind,
      'cls' in state ? named(state.cls) : null,
      'then' in state ? named(state.then) : 'next' in state ? named(state.next) : null,
    ]
  }

  it('names the lab inside a long class, before it starts and during it', () => {
    const list = day(['PROJ', '10:00', '14:00'], ['LAB', '12:00', '14:00'])
    expect(at(list, 11 * 60 + 50)).toEqual(['now', 'PROJ', 'LAB'])
    expect(at(list, 12 * 60 + 30)).toEqual(['now', 'PROJ', 'LAB'])
  })

  it('names both of two at the same time', () => {
    const list = day(['A', '10:00', '12:00'], ['B', '10:00', '12:00'])
    expect(at(list, 8 * 60)).toEqual(['later', 'A', 'B'])
    expect(at(list, 9 * 60 + 50)).toEqual(['soon', 'A', 'B'])
  })

  it('counts free time from the end of the longest one', () => {
    const list = day(
      ['LONG', '08:00', '12:00'],
      ['SHORT', '09:00', '10:00'],
      ['C', '14:00', '16:00'],
    )
    expect(dayStateOf(list, semester, { date: '2026-12-15', minutes: 12 * 60 + 30 })).toMatchObject(
      { kind: 'break', since: 12 * 60 },
    )
  })

  it('stays as it was for one after the other', () => {
    const list = day(['A', '08:00', '10:00'], ['B', '10:00', '12:00'], ['C', '14:00', '16:00'])
    expect(at(list, 7 * 60)).toEqual(['later', 'A', 'B'])
    expect(at(list, 9 * 60)).toEqual(['now', 'A', 'B'])
    expect(at(list, 13 * 60 + 50)).toEqual(['soon', 'C', null])
    expect(at(list, 15 * 60)).toEqual(['now', 'C', null])
  })
})

describe('a day without classes', () => {
  const why = (date: string) => {
    const state = dayStateOf([], semester, { date, minutes: 9 * 60 })
    return state.kind === 'off' ? state.why : state.kind
  }

  it('is free in a teaching week, and off in a break', () => {
    expect(why('2026-12-15')).toBe('none')
    expect(why('2026-12-19')).toBe('weekend')
    expect(why('2026-12-25')).toBe('holiday')
    expect(why('2027-01-05')).toBe('break')
    // The last teaching week's Sunday.
    expect(why('2027-01-17')).toBe('weekend')
  })

  it('isn’t called free outside the semester’s weeks, at a weekend neither', () => {
    expect(why('2027-01-18')).toBe('outside')
    expect(why('2027-01-23')).toBe('outside')
    // Between semesters the API answers with the one to come.
    expect(why('2026-12-11')).toBe('outside')
  })
})

describe('the calendar', () => {
  const day = '2026-12-22'

  it('shows 8 to 20, and more when a class needs it', () => {
    expect(gridHours([])).toEqual({ from: 480, to: 1200 })
    const late = toClasses([occurrence(day, '19:00', '21:30')])
    expect(gridHours(late)).toEqual({ from: 480, to: 1320 })
  })

  it('puts classes that overlap side by side, and only those', () => {
    const classes = toClasses([
      occurrence(day, '08:00', '10:00', 'A'),
      occurrence(day, '09:00', '11:00', 'B'),
      occurrence(day, '10:00', '12:00', 'C'),
      occurrence(day, '12:00', '14:00', 'D'),
    ])
    const lanes = lanesOf(classes)
    expect(classes.map((c) => lanes.get(c.key))).toEqual([
      { lane: 0, lanes: 2 },
      { lane: 1, lanes: 2 },
      { lane: 0, lanes: 2 },
      { lane: 0, lanes: 1 },
    ])
  })

  it('counts free time from the latest end, from half an hour', () => {
    const classes = toClasses([
      occurrence(day, '08:00', '12:00', 'A'),
      occurrence(day, '09:00', '10:00', 'B'),
      occurrence(day, '12:20', '14:00', 'C'),
      occurrence(day, '14:30', '16:00', 'D'),
    ])
    expect(breaksOf(classes).map(({ from, to }) => [from, to])).toEqual([[840, 870]])
  })

  it('gives no two subjects one look', () => {
    const names = Array.from({ length: 20 }, (_, i) => `Subject ${i}`)
    const looks = [...subjectLooks(names).values()].map((look) => `${look.tone} ${look.shape}`)
    expect(new Set(looks).size).toBe(20)
    expect(subjectLooks([...names].reverse())).toEqual(subjectLooks(names))
  })
})

describe('where a class is', () => {
  it('knows an online class from a room', () => {
    expect(['Online', 'ONLINE', 'on-line', ' online (Teams)'].every(isOnline)).toBe(true)
    expect(['A204', 'Onl 3', 'SPM202', 'Sala Online'].some(isOnline)).toBe(false)
  })
})
