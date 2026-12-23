import { describe, expect, it, vi } from 'vitest'
import { readTimeline, type CvDeadline } from './useCampusVirtualActivities'

const hour = 3_600_000
const start = Date.parse('2026-12-01T00:00:00Z')

/** Campus Virtual's timeline of `count` deadlines an hour apart, answering at most 50 at once. */
function campusVirtual(count: number, dueAt = (i: number) => start + i * hour) {
  const all = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    dueAt: new Date(dueAt(i)).toISOString(),
  }))
  const asked: string[] = []
  vi.stubGlobal('fetch', (request: Request) => {
    const query = new URL(request.url).searchParams
    const [from, to] = [Date.parse(query.get('from') ?? ''), Date.parse(query.get('to') ?? '')]
    asked.push(query.get('from') ?? '')
    const found = all.filter(({ dueAt }) => Date.parse(dueAt) >= from && Date.parse(dueAt) <= to)
    return Promise.resolve(Response.json(found.slice(0, 50)))
  })
  return asked
}

const read = async (to = start + 1000 * hour) =>
  (await readTimeline(start, to, new AbortController().signal)).map(({ id }: CvDeadline) => id)
const upTo = (count: number) => Array.from({ length: count }, (_, i) => i + 1)

describe("Campus Virtual's timeline", () => {
  it('is one read when it all fits', async () => {
    const asked = campusVirtual(49)
    expect(await read()).toEqual(upTo(49))
    expect(asked).toHaveLength(1)
  })

  it('is asked on from the last deadline of a full answer, each deadline once', async () => {
    const asked = campusVirtual(120)
    expect(await read()).toEqual(upTo(120))
    expect(asked).toHaveLength(3)
  })

  it('ends when more than a full answer is due at the same moment', async () => {
    campusVirtual(80, () => start)
    expect(await read()).toEqual(upTo(50))
  })

  it('stays within the time asked for', async () => {
    campusVirtual(120)
    expect(await read(start + 9 * hour)).toEqual(upTo(10))
  })
})
