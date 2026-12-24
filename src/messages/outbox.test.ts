import { onlineManager } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The conversation on Campus Virtual, and what each request does. */
let there: { id: string; own: boolean; text: string; sentAt: string }[]
let nextId: number
/** What the page has of the conversation. */
let known: { id: string }[]
let sending: (text: string) => Promise<void>
let reading: () => Promise<void>
const sent: string[] = []
const reloaded = vi.fn()

const put = (text: string) =>
  there.push({ id: String(nextId++), own: true, text, sentAt: new Date().toISOString() })
const lost = () => Promise.reject(new TypeError('no answer'))
/** Campus Virtual gets it, and the answer doesn't come. */
const savedButLost = (text: string) => {
  put(text)
  return lost()
}

vi.mock('../api/useCvChat', () => ({
  knownMessages: () => known,
  forgetLatest: (id: string | null) => void reloaded(id),
  conversationIdOf: () => Promise.resolve('7'),
  readLatest: () => reading().then(() => [...there]),
  sendMessage: (_id: string, text: string) => {
    sent.push(text)
    return sending(text)
  },
  startConversation: (_user: string, text: string) => {
    sent.push(text)
    return sending(text).then(() => ({ conversation: { id: '7' } }))
  },
}))

const BOX = 'campuspulse.outbox.dm:2'
const to = { ref: 'dm:2' as const, conversationId: '7', userId: '2', name: 'Dan' }
const waiting = () =>
  (
    JSON.parse(localStorage.getItem(BOX) ?? '{"list":[]}') as {
      list: { id: string; text: string; state: string; unsure: boolean; unread: boolean }[]
    }
  ).list
const after = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** After the last look for a message that got no answer. */
const looked = () => after(14_000)

/** A page of the app (another one, or the same one loaded again). */
async function page() {
  vi.resetModules()
  const outbox = await import('./outbox')
  const notSent = vi.fn()
  outbox.onNotSent(notSent)
  return { ...outbox, notSent }
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  there = []
  nextId = 100
  known = []
  sent.length = 0
  sending = (text) => Promise.resolve(void put(text))
  reading = () => Promise.resolve()
  // One lock for every page, first come first served, as the browser has it.
  const lines = new Map<string, Promise<unknown>>()
  vi.stubGlobal('navigator', {
    locks: {
      request: (name: string, work: () => Promise<unknown>) => {
        const turn = (lines.get(name) ?? Promise.resolve()).then(work)
        lines.set(
          name,
          turn.catch(() => undefined),
        )
        return turn
      },
    },
  })
})
afterEach(() => {
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('shows a message at once, and it goes from the list when it is there', async () => {
  const { send, notSent } = await page()
  send(to, 'Hello')
  expect(waiting()).toMatchObject([{ text: 'Hello', state: 'sending' }])
  await after(0)
  expect(waiting()).toEqual([])
  expect(sent).toEqual(['Hello'])
  expect(notSent).not.toHaveBeenCalled()
})

it('sends in the order they were written', async () => {
  const { send } = await page()
  sending = async (text) => {
    await new Promise((resolve) => setTimeout(resolve, text === 'one' ? 5000 : 10))
    put(text)
  }
  send(to, 'one')
  send(to, 'two')
  await after(6000)
  expect(there.map(({ text }) => text)).toEqual(['one', 'two'])
})

describe('without an answer', () => {
  it('finds the message, and doesn’t call it not sent', async () => {
    const { send, notSent } = await page()
    sending = savedButLost
    send(to, 'Hello')
    await looked()
    expect(waiting()).toEqual([])
    expect(sent).toHaveLength(1)
    expect(notSent).not.toHaveBeenCalled()
  })

  it('says so when it isn’t there, also with the conversation closed, and sends it again', async () => {
    const { send, tryAgain, notSent } = await page()
    sending = lost
    send(to, 'Hello')
    await looked()
    expect(waiting()).toMatchObject([{ state: 'failed', unsure: true, unread: false }])
    expect(notSent).toHaveBeenCalledExactlyOnceWith(to)
    sending = (text) => Promise.resolve(void put(text))
    tryAgain(to, waiting()[0].id)
    await after(0)
    expect(waiting()).toEqual([])
    expect(there).toHaveLength(1)
  })

  it('looks before it sends again: one that arrived late isn’t sent twice', async () => {
    const { send, tryAgain } = await page()
    sending = lost
    send(to, 'Hello')
    await looked()
    put('Hello')
    tryAgain(to, waiting()[0].id)
    await after(0)
    expect(waiting()).toEqual([])
    expect(sent).toHaveLength(1)
  })

  it('doesn’t take an earlier message with the same words for it', async () => {
    put('yes')
    await after(10 * 60_000)
    const { send } = await page()
    sending = lost
    send(to, 'yes')
    await looked()
    expect(waiting()).toMatchObject([{ text: 'yes', state: 'failed' }])
  })

  it.each([
    ['3 minutes ahead', 3 * 60_000],
    ['2 hours behind', -2 * 3_600_000],
  ])('finds it with a clock that is %s, and still tells an older one apart', async (_, wrong) => {
    const { send } = await page()
    const { heardServerTime } = await import('../api/serverTime')
    const server = Date.now()
    vi.setSystemTime(server + wrong)
    const at = (ms: number) => new Date(server + ms)
    heardServerTime(at(0).toUTCString())
    there.push({ id: '50', own: true, text: 'yes', sentAt: at(-600_000).toISOString() })
    sending = lost
    send(to, 'yes')
    await looked()
    expect(waiting()).toMatchObject([{ text: 'yes', state: 'failed' }])
    sending = (text) => {
      there.push({ id: '101', own: true, text, sentAt: at(20_000).toISOString() })
      return lost()
    }
    send(to, 'Hello')
    await looked()
    expect(waiting()).toMatchObject([{ text: 'yes' }])
    expect(sent).toEqual(['yes', 'Hello'])
  })

  it('goes by the order alone when the server’s time isn’t known', async () => {
    known = [{ id: '90' }]
    const { send } = await page()
    vi.setSystemTime(Date.now() + 3 * 3_600_000)
    sending = (text) => {
      there.push({ id: '101', own: true, text, sentAt: new Date(0).toISOString() })
      return lost()
    }
    send(to, 'Hello')
    await looked()
    expect(waiting()).toEqual([])
  })

  it('says that it isn’t known while Campus Virtual can’t be read, and sends nothing then', async () => {
    const { send, tryAgain } = await page()
    sending = lost
    reading = lost
    send(to, 'Hello')
    await looked()
    expect(waiting()).toMatchObject([{ state: 'failed', unsure: true, unread: true }])
    tryAgain(to, waiting()[0].id)
    await after(0)
    expect(sent).toHaveLength(1)
    expect(waiting()).toMatchObject([{ state: 'failed', unread: true }])
  })
})

it('is done with one that was made but couldn’t be read again, and has the conversation loaded', async () => {
  const { send, notSent } = await page()
  const { ApiError } = await import('../api/client')
  sending = (text) => {
    put(text)
    return Promise.reject(new ApiError(502, { type: 'campus-virtual-written' }))
  }
  reading = lost
  send(to, 'Hello')
  await after(0)
  expect(waiting()).toEqual([])
  expect(notSent).not.toHaveBeenCalled()
  expect(reloaded).toHaveBeenCalledExactlyOnceWith('7')
})

it('knows a refusal at once, and doesn’t look for that message', async () => {
  const { send } = await page()
  const { ApiError } = await import('../api/client')
  sending = () => Promise.reject(new ApiError(422, { type: 'campus-virtual-write-refused' }))
  send(to, 'Hello')
  await after(0)
  expect(waiting()).toMatchObject([{ state: 'failed', refused: true, unsure: false }])
})

it.each([
  ['too many at once', 429, 'rate-limited', 30],
  ['a session that has ended', 401, null, null],
])(
  'doesn’t say that Campus Virtual refused what never got to it: %s',
  async (_why, status, type, wait) => {
    const { send } = await page()
    const { ApiError } = await import('../api/client')
    sending = () => Promise.reject(new ApiError(status, { type }, wait))
    send(to, 'Hello')
    await after(0)
    expect(waiting()).toMatchObject([
      { state: 'failed', refused: false, unsure: false, retryAt: wait && Date.now() + wait * 1000 },
    ])
  },
)

it('says “not sent” when the session couldn’t be renewed: the message never left', async () => {
  const { send } = await page()
  sending = () =>
    Promise.reject(Object.assign(new Error('no session'), { name: 'SessionUnavailableError' }))
  send(to, 'Hello')
  await after(0)
  expect(waiting()).toMatchObject([{ state: 'failed', refused: false, unsure: false }])
})

describe('a page closed while it was sending', () => {
  it('finds the message when it is opened again', async () => {
    const first = await page()
    // It arrives; the page is closed before the answer: its lock is free again.
    sending = (text) => {
      put(text)
      return new Promise(() => {})
    }
    first.send(to, 'Hello')
    await after(0)
    vi.stubGlobal('navigator', {})
    const { resumeOutbox, notSent } = await page()
    resumeOutbox()
    await after(0)
    expect(waiting()).toEqual([])
    expect(notSent).not.toHaveBeenCalled()
  })

  it('or says that it wasn’t sent', async () => {
    const first = await page()
    sending = () => new Promise(() => {})
    first.send(to, 'Hello')
    await after(0)
    vi.stubGlobal('navigator', {})
    const { resumeOutbox, notSent } = await page()
    resumeOutbox()
    await after(0)
    expect(waiting()).toMatchObject([{ state: 'failed', unsure: true }])
    expect(notSent).toHaveBeenCalledOnce()
  })
})

it('leaves a message that another tab is sending to that tab', async () => {
  const one = await page()
  sending = async (text) => {
    await new Promise((resolve) => setTimeout(resolve, 5000))
    put(text)
  }
  one.send(to, 'Hello')
  await after(100)
  const two = await page()
  two.resumeOutbox()
  await after(100)
  expect(waiting()).toMatchObject([{ state: 'sending' }])
  await after(6000)
  expect(waiting()).toEqual([])
  expect(sent).toHaveLength(1)
  expect(two.notSent).not.toHaveBeenCalled()
})

it('takes one off the list that the conversation shows after all', async () => {
  const { send, reconcile } = await page()
  sending = lost
  send(to, 'Hello')
  await looked()
  put('Hello')
  reconcile('dm:2', there as never)
  expect(waiting()).toEqual([])
})
