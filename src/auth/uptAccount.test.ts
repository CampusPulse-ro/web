import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { linkMicrosoft, linkWithCode, MicrosoftAgainError, startLink } from './uptAccount'

const ME = { id: 'ana', uptLinked: true }
let asked: string[]
/** What the API answers each path's end with, one after the other; a string is a problem's type. */
let answers: Record<string, (string | object)[]>

beforeEach(() => {
  asked = []
  answers = {}
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname.replace(/.*identities\//, '')
    const { accessToken, code } = (await request.json()) as { accessToken?: string; code?: string }
    asked.push([path, accessToken, code].filter(Boolean).join(' '))
    const answer = answers[path].shift()!
    return typeof answer === 'string'
      ? Response.json({ type: answer, emailHint: 'a***@example.com' }, { status: 409 })
      : Response.json(answer)
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('linking UPT', () => {
  const link = () => ({ accessToken: 'first', emailHint: 'a***@example.com' })

  it('is done, or waits for a code from the account’s email', async () => {
    answers['upt-microsoft'] = [ME, 'link-code-required']
    expect(await linkMicrosoft('first')).toEqual(ME)
    expect(await linkMicrosoft('first')).toEqual(link())
  })

  it('needs no code any more by the time it is asked for: it is linked then', async () => {
    answers = { 'upt-microsoft/link/start': ['link-code-not-needed'], 'upt-microsoft': [ME] }
    expect(await startLink(link(), 'en')).toEqual({ kind: 'linked', me: ME })
    expect(asked).toEqual(['upt-microsoft/link/start', 'upt-microsoft first'])
  })

  it('asks Microsoft once more when its answer has run out, and uses the same code', async () => {
    const verify = 'upt-microsoft/link/verify'
    answers[verify] = ['microsoft-token-invalid', 'microsoft-token-invalid', ME]
    const now = link()
    // Its window was closed: the code is still good.
    const closed = () => Promise.resolve({ kind: 'cancelled' as const })
    await expect(linkWithCode(now, '123456', closed)).rejects.toThrow(MicrosoftAgainError)
    const again = () => Promise.resolve({ kind: 'token' as const, accessToken: 'second' })
    expect(await linkWithCode(now, '123456', again)).toEqual(ME)
    expect(asked).toEqual([
      `${verify} first 123456`,
      `${verify} first 123456`,
      `${verify} second 123456`,
    ])
  })
})
