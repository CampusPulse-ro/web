import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './client'
import { LOOK_AFTER, sendAndLook } from './once'
import {
  readQuestionnaire,
  sentSince,
  submitQuestionnaire,
  type CvQuestionnaire,
} from './useCvQuestionnaires'

type Latest = CvQuestionnaire['latest']
const begun = { id: 7, status: 'begun', at: null } as const
const sent = (id: number | null, at: string | null = null) => ({ id, status: 'sent', at }) as const
const unknown = { id: 7, status: 'unknown', at: null } as const

describe('whether a response was sent between two reads', () => {
  it.each<[string, Latest, Latest, boolean | null]>([
    ['the one begun is sent now', begun, sent(7), true],
    ['a first one', null, sent(7), true],
    ['one after another', sent(5), sent(7), true],
    ['one without an id, later', sent(null, 'a'), sent(null, 'b'), true],
    ['still begun, also when it has closed', begun, begun, false],
    ['begun only by this send', null, begun, false],
    ['the one from before', sent(5), sent(5), false],
    ['the one begun is gone, and an older one shows', begun, sent(5), false],
    ['the same one may have an id only now', sent(null), sent(7), null],
    ['or none any more', sent(7), sent(null), null],
    ['nothing', null, null, false],
    ['Campus Virtual doesn’t tell', begun, unknown, null],
  ])('%s', (_what, before, now, is) => {
    expect(sentSince({ latest: before }, { latest: now })).toBe(is)
  })
})

describe('sending the answers', () => {
  let there: Latest
  let cmid = 0
  beforeEach(() => {
    vi.useFakeTimers()
    there = begun
    cmid++
    vi.spyOn(api, 'GET').mockImplementation((() =>
      Promise.resolve({ data: { latest: there }, response: new Response() })) as never)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** Sends, without hearing back; `after` is the latest response then. */
  async function send(after: Latest) {
    const end = sendAndLook(
      `questionnaire:${cmid}`,
      'answers',
      () => readQuestionnaire(cmid),
      () => {
        there = after
        return Promise.reject(new TypeError('Failed to fetch'))
      },
      sentSince,
    )
    await vi.advanceTimersByTimeAsync(LOOK_AFTER.reduce((sum, ms) => sum + ms, 0))
    return end
  }

  it('looks for the response when no answer comes', async () => {
    expect(await send(sent(7))).toBe('done')
  })
  it('says that they aren’t there, or that it can’t be told', async () => {
    expect(await send(begun)).toBe('missing')
    cmid++
    expect(await send(unknown)).toBe('untold')
  })

  it('names the questions that read back otherwise, though it may also not be known', async () => {
    const error = { type: 'campus-virtual-written', differs: [41, 43], mayBeWritten: true }
    vi.spyOn(api, 'POST').mockResolvedValue({
      error,
      response: new Response(null, { status: 502 }),
    } as never)
    expect(await submitQuestionnaire(1, 3, [])).toEqual([41, 43])
  })
})
