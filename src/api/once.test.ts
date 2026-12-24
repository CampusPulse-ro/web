import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './client'
import { afterWrite, fateOf, postOnce, sameWords, sendOnce, type Counted } from './once'
import { replyIn, type CvDiscussion } from './useCvForums'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const lost = () => Promise.reject(new TypeError('no answer'))
const looked = () => vi.advanceTimersByTimeAsync(14_000)
let key = 0

/** One post, tried as often as the test wants; `there` is what Campus Virtual has. */
function posting() {
  const name = `post ${key++}`
  const there: string[] = []
  const post = vi.fn((what: string) => Promise.resolve(void there.push(what)))
  let readable = true
  return {
    there,
    post,
    canRead: (yes: boolean) => (readable = yes),
    try: (what: string) =>
      postOnce(
        name,
        what,
        () => post(what).then(() => what),
        () => (readable ? Promise.resolve(there.includes(what) ? what : null) : lost()),
      ),
  }
}

describe('a post without an answer', () => {
  it('is done when it is there', async () => {
    const { there, post, ...it } = posting()
    post.mockImplementationOnce((what) => {
      there.push(what)
      return lost()
    })
    const end = it.try('hello')
    await looked()
    expect(await end).toEqual({ became: 'done', result: 'hello' })
  })

  it('that arrives late isn’t posted twice', async () => {
    const { there, post, ...it } = posting()
    post.mockImplementationOnce(lost)
    const first = it.try('hello')
    await looked()
    expect(await first).toEqual({ became: 'missing' })
    there.push('hello')
    expect(await it.try('hello')).toEqual({ became: 'done', result: 'hello' })
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('that arrives late is said, when another one is about to be posted', async () => {
    const { there, post, ...it } = posting()
    post.mockImplementationOnce(lost)
    void it.try('hello')
    await looked()
    there.push('hello')
    expect(await it.try('hello, corrected')).toEqual({ became: 'earlier' })
    expect(there).toEqual(['hello'])
    expect(await it.try('hello, corrected')).toMatchObject({ became: 'done' })
  })

  it('isn’t posted again while Campus Virtual can’t be read', async () => {
    const { post, canRead, ...it } = posting()
    post.mockImplementationOnce(lost)
    canRead(false)
    const first = it.try('hello')
    await looked()
    expect(await first).toEqual({ became: 'unknown' })
    expect(await it.try('hello')).toEqual({ became: 'unknown' })
    expect(post).toHaveBeenCalledTimes(1)
  })
})

describe('what a write that failed did, by the API’s word', () => {
  const problem = (status: number, type: string | null, more = {}) =>
    new ApiError(status, type === null ? '<h1>502 Bad Gateway</h1>' : { type, ...more })
  const session = Object.assign(new Error('expired'), { name: 'SessionUnavailableError' })

  it.each([
    ['made, only not read again', problem(502, 'campus-virtual-written'), 'made'],
    ['no answer at all', new TypeError('Failed to fetch'), 'unknown'],
    ['nginx gave up', problem(502, null), 'unknown'],
    [
      'nginx waited too long, in its own words',
      // `deploy/pi/nginx-campuspulse-errors.conf` of the API.
      problem(504, 'https://tools.ietf.org/html/rfc9110#section-15.6.5', {
        title: 'Gateway Timeout',
        status: 504,
        detail: 'The API took too long to answer.',
        mayBeWritten: true,
      }),
      'unknown',
    ],
    ['the API failed in the middle', problem(500, 'https://rfc/9110#15.6.1'), 'unknown'],
    [
      'Campus Virtual didn’t answer the write',
      problem(502, 'campus-virtual-unavailable', { mayBeWritten: true }),
      'unknown',
    ],
    [
      'refused, but a try before it went in',
      problem(409, 'campus-virtual-not-allowed', { mayBeWritten: true }),
      'unknown',
    ],
    ['Campus Virtual not reached', problem(502, 'campus-virtual-unavailable'), 'not'],
    ['Campus Virtual’s own error', problem(502, 'campus-virtual-error'), 'not'],
    [
      'the API’s time limit',
      problem(504, 'https://tools.ietf.org/html/rfc9110#section-15.6.5'),
      'not',
    ],
    ['refused', problem(422, 'campus-virtual-write-refused'), 'not'],
    ['too many at once', problem(429, 'rate-limited'), 'not'],
    ['never left', session, 'not'],
  ])('%s', (_which, error, fate) => expect(fateOf(error)).toBe(fate))

  it('and its answer: the page, or that it has to be loaded again', () => {
    const reload = vi.fn()
    const answer = (status: number, body: unknown) => ({
      response: new Response(null, { status }),
      ...(status === 200 ? { data: body } : { error: body }),
    })
    expect(afterWrite(answer(200, 'page'), reload)).toBe('page')
    expect(reload).not.toHaveBeenCalled()
    expect(afterWrite(answer(502, { type: 'campus-virtual-written' }), reload)).toBeNull()
    expect(reload).toHaveBeenCalledOnce()
    expect(() => afterWrite(answer(502, { type: 'campus-virtual-error' }), reload)).toThrow()
  })
})

describe('a post that failed', () => {
  it.each([
    ['refused', 422, 'campus-virtual-write-refused'],
    ['Campus Virtual’s own error', 502, 'campus-virtual-error'],
  ])('%s: thrown without looking', async (_which, status, type) => {
    const { post, ...it } = posting()
    const refusal = new ApiError(status, { type })
    post.mockRejectedValueOnce(refusal)
    await expect(it.try('hello')).rejects.toBe(refusal)
  })

  it('but was made is done, also when it can’t be read, and never posted again', async () => {
    const { there, post, canRead, ...it } = posting()
    const made = () => {
      there.push('hello')
      return Promise.reject(new ApiError(502, { type: 'campus-virtual-written' }))
    }
    post.mockImplementationOnce(made)
    const read = it.try('hello')
    await vi.advanceTimersByTimeAsync(0)
    expect(await read).toEqual({ became: 'done', result: 'hello' })
    canRead(false)
    post.mockImplementationOnce(made)
    const unread = it.try('hello')
    await vi.advanceTimersByTimeAsync(0)
    expect(await unread).toEqual({ became: 'done', result: null })
  })

  it('though a try before it went in is done; if not, its reason counts', async () => {
    const { there, post, ...it } = posting()
    const refusal = new ApiError(409, { type: 'campus-virtual-not-allowed', mayBeWritten: true })
    post.mockRejectedValue(refusal)
    const refused = it.try('hello').catch((thrown: unknown) => thrown)
    await looked()
    expect(await refused).toBe(refusal)
    there.push('hello again')
    const done = it.try('hello again')
    await looked()
    expect(await done).toEqual({ became: 'done', result: 'hello again' })
  })
})

it('knows the same words after Moodle has changed their spaces and entities', () => {
  expect(sameWords('Two\n\nlines & more ', 'Two lines &amp more')).toBe(false)
  expect(sameWords('Two\n\nlines & more ', 'Two lines  more')).toBe(true)
  expect(sameWords(':)', ':(')).toBe(false)
})

describe('which post is the reply', () => {
  const post = (id: number, parentId: number, text: string, own = true) => ({
    id,
    parentId,
    own,
    html: `<p>${text}</p>`,
  })
  const discussion = (...posts: object[]) => ({ posts }) as CvDiscussion
  const reply = { parentId: 1, message: 'I agree', known: [1, 2] }

  it('is the student’s own, new, in its place and with its words', () => {
    const found = replyIn(discussion(post(1, 0, 'Hi', false), post(9, 1, 'I agree')), reply)
    expect(found?.id).toBe(9)
  })

  it.each([
    ['a reply to another post', post(9, 2, 'I agree')],
    ['one with other words', post(9, 1, 'I don’t')],
    ['someone else’s', post(9, 1, 'I agree', false)],
    ['one that was there before', post(2, 1, 'I agree')],
  ])('but not: %s', (_which, other) => {
    expect(replyIn(discussion(other), reply)).toBeUndefined()
  })
})

describe('something that can only be counted', () => {
  /** Entries on Campus Virtual, added one try at a time. */
  function adding(start: Counted = { count: 0 }) {
    const name = `entry ${key++}`
    const there = { ...start }
    let readable = true
    const post = vi.fn(() => Promise.resolve(void there.count++))
    return {
      there,
      post,
      canRead: (yes: boolean) => (readable = yes),
      try: (what: string) =>
        sendOnce(name, what, () => (readable ? Promise.resolve({ ...there }) : lost()), post),
    }
  }

  it('has arrived when there is one more', async () => {
    const { there, post, ...it } = adding({ count: 2 })
    post.mockImplementationOnce(() => {
      there.count++
      return lost()
    })
    const end = it.try('mine')
    await looked()
    expect(await end).toBe('done')
  })

  it('isn’t added twice when it arrives late', async () => {
    const { there, post, ...it } = adding()
    post.mockImplementationOnce(lost)
    const first = it.try('mine')
    await looked()
    expect(await first).toBe('missing')
    there.count++
    expect(await it.try('mine')).toBe('done')
    expect(await it.try('another')).toBe('done')
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('is done when the API says so, though it can’t be counted', async () => {
    const { post, ...it } = adding({ count: 1, blind: true })
    post.mockRejectedValueOnce(new ApiError(502, { type: 'campus-virtual-written' }))
    expect(await it.try('anonymous')).toBe('done')
  })

  it('isn’t sent before it is known what is there', async () => {
    const { post, canRead, ...it } = adding()
    canRead(false)
    expect(await it.try('mine')).toBe('unread')
    expect(post).not.toHaveBeenCalled()
  })

  it('can’t be told where Campus Virtual doesn’t show it', async () => {
    const { post, ...it } = adding({ count: 1, blind: true })
    post.mockImplementationOnce(lost)
    const end = it.try('anonymous')
    await looked()
    expect(await end).toBe('untold')
    // The student looked there and decided.
    expect(await it.try('anonymous')).toBe('done')
  })
})
