import { describe, expect, it } from 'vitest'
import type { Semester, StudentSettings } from './api'
import { addDays } from './dates'
import { needOn, needsOf, notBegun, stepFor } from './semesters'

const settings = (more: object, next?: object) =>
  ({
    studyGroup: { id: 'g1' },
    fromAnotherSemester: false,
    noLongerOffered: false,
    chooseSubjects: false,
    nextSemester: next
      ? { semesterId: 's2', number: 2, startsOn: '2027-02-22', pickGroupAgain: false, ...next }
      : null,
    ...more,
  }) as unknown as StudentSettings

describe('what a semester still needs', () => {
  it('is its group first, and only then its subjects', () => {
    const now = settings({ noLongerOffered: true, chooseSubjects: true })
    expect(needsOf(now)).toEqual([{ what: 'group', coming: null, why: 'noLongerOffered' }])
    const next = settings({}, { pickGroupAgain: true, chooseSubjects: true })
    expect(needsOf(next)).toMatchObject([{ what: 'group', coming: { number: 2 } }])
    expect(needsOf(settings({}))).toEqual([])
  })

  it('a notification opens the step of the semester that needs it, this one first', () => {
    expect(stepFor('subjects', settings({ chooseSubjects: true }, { chooseSubjects: true }))).toBe(
      '/profile/subjects',
    )
    expect(stepFor('subjects', settings({}, { chooseSubjects: true }))).toBe(
      '/profile/subjects?semester=s2',
    )
    expect(stepFor('group', settings({}, { pickGroupAgain: true }))).toBe('/setup?semester=s2')
    // Settled since, or not known yet.
    expect(stepFor('group', settings({}))).toBeNull()
    expect(stepFor('group', undefined)).toBeNull()
  })
})

describe('what the timetable asks for', () => {
  const semester = (id: string, number: number, first: string) =>
    ({ id, number, weeks: [{ number: 1, startsOn: first }] }) as unknown as Semester
  const first = semester('s1', 1, '2026-09-28')
  const second = semester('s2', 2, '2027-02-22')
  const next = settings({}, { chooseSubjects: true })
  /** On the week of `monday`, looked at on `today`. */
  const on = (monday: string, today: string, from = next, current = first) =>
    needOn(from, current, { from: monday, to: addDays(monday, 6), today })

  it('is about the coming semester on its own days, whenever they are looked at', () => {
    expect(on('2027-02-22', '2026-12-23')?.coming?.number).toBe(2)
    expect(on('2026-12-21', '2026-12-23')).toBeNull()
  })

  it('is about the coming semester on this week too, from two weeks before it', () => {
    expect(on('2027-02-08', '2027-02-10')?.coming?.number).toBe(2)
    expect(on('2027-02-01', '2027-02-10')).toBeNull()
    expect(on('2027-02-01', '2027-02-04')).toBeNull()
  })

  it('is about each semester on its own days', () => {
    const both = settings({ chooseSubjects: true }, { chooseSubjects: true })
    expect(on('2027-01-18', '2027-01-20', both)?.coming).toBeNull()
    expect(on('2027-02-22', '2027-01-20', both)?.coming?.number).toBe(2)
    // The coming one is settled: its days have nothing to ask, whatever this one needs.
    const thisOne = settings({ chooseSubjects: true }, {})
    expect(on('2027-02-22', '2027-01-20', thisOne)).toBeNull()
  })

  // From the last classes of one semester on, the API's current semester is the next: all through the
  // exams, and in the two weeks before it begins.
  it('is about a semester that is current already but has not begun as a coming one', () => {
    const now = settings({ chooseSubjects: true })
    expect(on('2027-01-25', '2027-01-27', now, second)).toBeNull()
    expect(on('2027-02-22', '2027-01-27', now, second)?.coming).toEqual({
      semesterId: 's2',
      number: 2,
      startsOn: '2027-02-22',
    })
    expect(on('2027-02-08', '2027-02-10', now, second)?.coming?.number).toBe(2)
    expect(on('2027-02-22', '2027-02-22', now, second)).toEqual({ what: 'subjects', coming: null })
    expect(notBegun(second, '2027-02-22')).toBeNull()
  })

  it('waits until the settings and the semester speak of the same one', () => {
    const now = settings({ semesterId: 's2', chooseSubjects: true })
    expect(on('2027-02-08', '2027-02-10', now, first)).toBeNull()
    expect(on('2027-02-08', '2027-02-10', now, second)?.what).toBe('subjects')
  })
})
