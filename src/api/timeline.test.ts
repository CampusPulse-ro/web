import { describe, expect, it } from 'vitest'
import { lateFrom, readTimeline } from './timeline'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const start = Date.parse('2026-12-01T00:00:00Z')

/** Campus Virtual's timeline of `count` deadlines an hour apart, answering at most 50 at once. */
function campusVirtual(count: number, dueAt = (i: number) => start + i * HOUR) {
  const all = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    dueAt: new Date(dueAt(i)).toISOString(),
  }))
  const asked: string[] = []
  const part = (from: string, to: string) => {
    asked.push(from)
    return Promise.resolve(all.filter(({ dueAt }) => dueAt >= from && dueAt <= to).slice(0, 50))
  }
  const read = async (to = start + 1000 * HOUR) =>
    (await readTimeline(start, to, part)).map(({ id }) => id)
  return { asked, read }
}
const upTo = (count: number) => Array.from({ length: count }, (_, i) => i + 1)

describe("Campus Virtual's timeline", () => {
  it('is one read when it all fits', async () => {
    const { asked, read } = campusVirtual(49)
    expect(await read()).toEqual(upTo(49))
    expect(asked).toHaveLength(1)
  })

  it('is asked on from the last deadline of a full answer, each deadline once', async () => {
    const { asked, read } = campusVirtual(120)
    expect(await read()).toEqual(upTo(120))
    expect(asked).toHaveLength(3)
  })

  it('goes on after a moment at which more than a full answer is due', async () => {
    const ids = await campusVirtual(90, (i) => start + (i < 80 ? 0 : i * HOUR)).read()
    expect(ids).toEqual([...upTo(50), 81, 82, 83, 84, 85, 86, 87, 88, 89, 90])
  })

  it('stays within the time asked for', async () => {
    expect(await campusVirtual(120).read(start + 9 * HOUR)).toEqual(upTo(10))
  })
})

describe('how far back late work goes', () => {
  const now = Date.parse('2026-12-15T09:30:00Z')
  it.each([
    ['to the start of the semester', '2026-09-28', Date.parse('2026-09-28T00:00:00Z')],
    ['30 days in a semester’s first weeks', '2026-12-07', now - 30 * DAY],
    ['180 days before the semester has begun', '2027-02-22', now - 180 * DAY],
    ['180 days when the calendar can’t be read', null, now - 180 * DAY],
  ])('%s', (_, startsOn, from) => expect(lateFrom(startsOn, now)).toBe(from))
})
