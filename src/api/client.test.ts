import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, setSessionHooks } from './client'
import { serverNow } from './serverTime'

const accountGone = vi.fn()

/** What the next request answers. */
const answer = (status: number, body: object | null) =>
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      new Response(body && JSON.stringify(body), {
        status,
        headers: body ? { 'Content-Type': 'application/problem+json' } : {},
      }),
    ),
  )

beforeEach(() => {
  accountGone.mockClear()
  setSessionHooks({
    accessToken: () => Promise.resolve('a-token'),
    replaceRejected: () => Promise.resolve(null),
    sessionRefused: vi.fn(),
    accountGone,
  })
})
afterEach(() => {
  setSessionHooks(null)
  vi.unstubAllGlobals()
})

it('ends the session only when the API says that the account is gone', async () => {
  answer(404, { type: 'account-gone' })
  await api.GET('/me')
  expect(accountGone).toHaveBeenCalledExactlyOnceWith('a-token')
})

it.each([
  ['nothing', null],
  ['another reason', { type: 'campus-virtual-not-found' }],
  ['a reason without a type', { title: 'Not Found' }],
])('keeps it for any other 404 (%s)', async (_what, body) => {
  answer(404, body)
  await api.GET('/me/subjects')
  expect(accountGone).not.toHaveBeenCalled()
})

it('tells fetch itself which request goes also from a page being closed: Firefox reads it nowhere else', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(Response.json({})))
  vi.stubGlobal('fetch', fetch)
  const params = { path: { cmid: 90, attemptId: 7 } }
  const body = { confirm: false, timeUp: true, answers: [], filesKept: [] }
  const finish = '/me/campus-virtual/quizzes/{cmid}/attempts/{attemptId}/finish'
  await api.POST(finish, { params, body, keepalive: true })
  await api.POST(finish, { params, body })
  expect(fetch.mock.calls.map(([, init]) => init?.keepalive)).toEqual([true, false])
})

it('hears the server’s time from what is sent, not from a copy the browser may have kept', async () => {
  const at = (minutes: number) => new Date(Date.now() + minutes * 60_000)
  const answers = (date: Date) =>
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({}, { headers: { Date: date.toUTCString() } })),
    )
  answers(at(-90))
  await api.GET('/me')
  expect(serverNow()).toBeNull()
  answers(at(3))
  await api.PUT('/me/language', { body: { language: 'en' } })
  expect(Math.abs(serverNow()! - at(3).getTime())).toBeLessThan(2000)
})
