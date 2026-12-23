import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './client'
import { postOnce, sameWords, sendOnce, type Counted } from './once'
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

it('throws a refusal, without looking', async () => {
  const { post, ...it } = posting()
  const refusal = new ApiError(422, { type: 'campus-virtual-write-refused' })
  post.mockRejectedValueOnce(refusal)
  await expect(it.try('hello')).rejects.toBe(refusal)
})

it('takes Campus Virtual’s own error for an answer, after one look', async () => {
  const { post, ...it } = posting()
  const error = new ApiError(502, { type: 'campus-virtual-error' })
  post.mockRejectedValueOnce(error)
  const end = it.try('hello').catch((thrown: unknown) => thrown)
  await vi.advanceTimersByTimeAsync(0)
  expect(await end).toBe(error)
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
