import { describe, expect, it } from 'vitest'
import type { Deadline } from '../api/client'
import type { CvAssignment, CvDeadline } from '../api/useCampusVirtualActivities'
import {
  bucketOf,
  dueNext,
  dueSoon,
  lateFirst,
  mergeDue,
  pastAssignments,
  type DueItem,
} from './items'

const DAY = 86_400_000
const now = Date.parse('2026-12-15T12:00:00Z') // a Tuesday, 14:00 on campus
const iso = (days: number) => new Date(now + days * DAY).toISOString()

const own = (id: string, days: number, done = false) =>
  ({ id, title: id, dueAt: iso(days), done }) as Deadline
const cv = (id: number, days: number, more: Partial<CvDeadline> = {}) =>
  ({
    id,
    name: `${id} is due`,
    activityName: `Lab ${id}`,
    module: 'assign',
    cmid: id,
    dueAt: iso(days),
    ...more,
  }) as CvDeadline
const assignment = (cmid: number, more: Partial<CvAssignment>) =>
  ({ cmid, name: `Lab ${cmid}`, courseId: 3, courseName: 'DSA', ...more }) as CvAssignment
const keys = (items: DueItem[]) => items.map((item) => item.key)

describe('one list of deadlines', () => {
  it('merges the student’s own and Campus Virtual’s, soonest first', () => {
    const items = mergeDue([own('a', 2), own('b', -1)], [cv(7, 1)], { now })
    expect(keys(items)).toEqual(['own:b', 'cv:7', 'own:a'])
    expect(items[1]).toMatchObject({ title: 'Lab 7', ref: 'cm:7' })
    expect(mergeDue(undefined, undefined)).toEqual([])
  })

  it('goes by the student’s extension, from the timeline or the list', () => {
    const [item] = mergeDue([], [cv(7, -1, { extensionDue: iso(3) })], { now })
    expect(item).toMatchObject({ extended: true, dueAt: now + 3 * DAY })
    const extensions = new Map([[8, now + 5 * DAY]])
    expect(mergeDue([], [cv(8, -1)], { now, extensions })[0].dueAt).toBe(now + 5 * DAY)
    // One that ends before the date everybody has changes nothing.
    const earlier = mergeDue([], [cv(7, 2, { extensionDue: iso(1) })], { now })[0]
    expect(earlier).toMatchObject({ extended: false, dueAt: now + 2 * DAY })
  })

  it('closes an assignment past its cut-off, unless an extension still runs', () => {
    const assignments = new Map([[7, assignment(7, { cutoffAt: iso(-1) })]])
    const closed = (more: Partial<CvDeadline> = {}) =>
      mergeDue([], [cv(7, -2, more)], { now, assignments })[0]
    expect(closed()).toMatchObject({ closed: true })
    expect(closed({ extensionDue: iso(1) })).toMatchObject({ closed: false })
  })
})

describe('late work on Deadlines', () => {
  const late = (...days: number[]) =>
    mergeDue(
      days.map((day) => own(`${-day}d`, day)),
      [],
      { now },
    )

  it('shows the newest three, and how many more there are', () => {
    const { shown, more } = lateFirst(late(-9, -1, -30, -4, -2), false)
    expect(keys(shown)).toEqual(['own:1d', 'own:2d', 'own:4d'])
    expect(more).toBe(2)
  })

  it('shows every one when asked, and when there are only three', () => {
    expect(keys(lateFirst(late(-9, -1, -30, -4), true).shown)).toEqual([
      'own:1d',
      'own:4d',
      'own:9d',
      'own:30d',
    ])
    expect(lateFirst(late(-1, -2, -3), false)).toMatchObject({ more: 0 })
  })
})

describe('Today’s “Due soon”', () => {
  const list = (...items: [string, number][]) =>
    mergeDue(
      items.map(([id, days]) => own(id, days)),
      [],
      { now },
    )

  it('shows the latest overdue one, then the next two', () => {
    const items = list(['old', -9], ['late', -1], ['next', 1], ['after', 2], ['far', 9])
    expect(keys(dueSoon(items, now))).toEqual(['own:late', 'own:next', 'own:after'])
  })

  it('shows more overdue ones only where nothing comes', () => {
    const late: [string, number][] = [
      ['a', -4],
      ['b', -3],
      ['c', -2],
      ['d', -1],
    ]
    expect(keys(dueSoon(list(...late), now))).toEqual(['own:b', 'own:c', 'own:d'])
    expect(keys(dueSoon(list(...late, ['next', 1]), now))).toEqual(['own:c', 'own:d', 'own:next'])
  })

  it('leaves out what is done or closed', () => {
    const assignments = new Map([[7, assignment(7, { cutoffAt: iso(-1) })]])
    const items = mergeDue([own('done', 1, true), own('open', 2)], [cv(7, -2)], {
      now,
      assignments,
    })
    expect(keys(dueSoon(items, now))).toEqual(['own:open'])
  })
})

describe('what a course wants next', () => {
  it('is the next one due, and only when there is none the late one that passed last', () => {
    const at = (...days: number[]) => days.map((day) => ({ dueAt: now + day * DAY }))
    expect(dueNext(at(-60, -2, 1, 5), now)).toEqual({ dueAt: now + DAY })
    expect(dueNext(at(-60, -2), now)).toEqual({ dueAt: now - 2 * DAY })
    expect(dueNext([], now)).toBeNull()
  })
})

describe('assignments the timeline has dropped', () => {
  it('lists those past their date that are not shown already', () => {
    const list = [
      assignment(1, { dueAt: iso(-3) }),
      assignment(2, { dueAt: iso(-3) }),
      assignment(3, { dueAt: iso(3) }),
      assignment(4, { dueAt: null }),
      assignment(5, { dueAt: iso(-3), extensionDue: iso(1) }),
    ]
    const past = pastAssignments(list, new Set([2]), now)
    expect(past.map((item) => item.ref)).toEqual(['cm:1'])
    expect(past[0]).toMatchObject({ ended: true, dueAt: now - 3 * DAY })
  })
})

describe('the groups, by the campus calendar', () => {
  const bucket = (instant: string) => bucketOf(Date.parse(instant), now)

  it('splits today from tomorrow at campus midnight', () => {
    expect(bucket('2026-12-15T11:59:00Z')).toBe('overdue')
    expect(bucket('2026-12-15T21:59:00Z')).toBe('today')
    expect(bucket('2026-12-15T22:00:00Z')).toBe('tomorrow')
  })

  it('ends this week on Sunday', () => {
    expect(bucket('2026-12-20T21:59:00Z')).toBe('thisWeek')
    expect(bucket('2026-12-20T22:00:00Z')).toBe('later')
  })
})
