import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, setSessionHooks } from './client'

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
