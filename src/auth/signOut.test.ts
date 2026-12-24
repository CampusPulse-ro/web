import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TokenResponse } from '../api/client'

const freshPage = vi.fn<(path: string) => void>()
vi.mock('./freshPage', () => ({ freshPage: (path: string) => freshPage(path) }))

const SESSION = 'campuspulse.session'
/** What the student was writing, and how they had arranged the app. */
const UNSENT = {
  'campuspulse.draft.42': 'See you at',
  'campuspulse.quiz.pending.7': '{}',
  'campuspulse.quiz.running': '{}',
  'campuspulse.workspace.ana': '{}',
}
/** What shows what the student did or got. */
const TRACES = {
  'campuspulse.receipt.84': '{}',
  'campuspulse.seenGrades': '{}',
  'campuspulse.fileInfo': '{}',
  'campuspulse.queryCache': '{}',
  'campuspulse.remind.off': '[]',
  // Not a name anyone listed: a new one goes too.
  'campuspulse.somethingNew': 'x',
}
const LANGUAGE = { 'campuspulse.language': 'ro' }

const stored = () => Object.fromEntries(Object.entries({ ...localStorage }).sort())
const store = (items: Record<string, string>) => {
  for (const [key, value] of Object.entries(items)) localStorage.setItem(key, value)
}

const tokensFor = (id: string) =>
  ({
    accessToken: `access-${id}`,
    accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
    refreshToken: `refresh-${id}`,
    isNew: false,
    user: { id, email: `${id}@example.com`, emailIsUpt: false },
  }) as TokenResponse

/** What the API answers a refresh with. */
let refreshed: () => Response
let sent: string[]

/** The app as a page that was just loaded. */
async function load() {
  vi.resetModules()
  const session = await import('./session')
  const { staging, stageOf } = await import('../activities/assign/staging')
  await session.restoreSavedSession()
  return { ...session, staging, stageOf }
}

/** Ana's page, signed in, with a hand-in being written. */
async function signedIn() {
  store({
    ...LANGUAGE,
    ...UNSENT,
    ...TRACES,
    [SESSION]: JSON.stringify({ refreshToken: 'refresh-ana', userId: 'ana' }),
  })
  const page = await load()
  await page.resumeSession()
  expect(page.getSessionState().status).toBe('signedIn')
  page.staging.text(84, 'My essay', '')
  return page
}

/** The API stops knowing the session; the next request finds out. */
async function expire(page: Awaited<ReturnType<typeof load>>) {
  refreshed = () => new Response(null, { status: 401 })
  vi.setSystemTime(Date.now() + 3_600_000)
  const { api } = await import('../api/client')
  await api.GET('/me')
  expect(page.getSessionState()).toEqual({ status: 'signedOut', reason: 'sessionExpired' })
}

/** The same change, as another tab hears of it. */
const tellOtherTab = () =>
  window.dispatchEvent(new StorageEvent('storage', { key: SESSION, newValue: null }))

/** A page that is gone doesn't hear what happens in the browser any more. */
let unload: (() => void)[] = []

beforeEach(() => {
  const listen = window.addEventListener.bind(window)
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      listen(type, listener)
      unload.push(() => window.removeEventListener(type, listener))
    },
  )
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  localStorage.clear()
  sessionStorage.clear()
  freshPage.mockClear()
  refreshed = () => Response.json(tokensFor('ana'))
  sent = []
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname
    sent.push(path)
    if (path === '/auth/refresh') return refreshed()
    return new Response(null, { status: 204 })
  })
})
afterEach(() => {
  for (const remove of unload) remove()
  unload = []
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('signing out', () => {
  it('leaves nothing of the student but the language, and loads the page anew', async () => {
    const page = await signedIn()
    sessionStorage.setItem('campuspulse.activityHints', '{}')
    await page.signOut()
    expect(stored()).toEqual(LANGUAGE)
    expect(sessionStorage).toHaveLength(0)
    expect(page.stageOf(84).text).toBeNull()
    expect(sent).toContain('/auth/sign-out')
    expect(freshPage).toHaveBeenCalledExactlyOnceWith('/sign-in')
  })

  it('does the same for an account that is gone, and says so on the new page', async () => {
    const page = await signedIn()
    page.accountDeleted()
    await vi.waitFor(() => expect(freshPage).toHaveBeenCalledExactlyOnceWith('/sign-in'))
    expect(stored()).toEqual(LANGUAGE)
    const next = await load()
    expect(next.getSessionState()).toEqual({ status: 'signedOut', reason: 'accountDeleted' })
    // Said once.
    expect((await load()).getSessionState()).toEqual({ status: 'signedOut', reason: null })
  })

  it('counts for a page that Back brings up again as it was left', async () => {
    const back = () =>
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    const page = await signedIn()
    back()
    expect(page.getSessionState().status).toBe('signedIn')
    expect(freshPage).not.toHaveBeenCalled()
    // Someone else signed in since.
    localStorage.setItem(SESSION, JSON.stringify({ refreshToken: 'refresh-dan', userId: 'dan' }))
    back()
    expect(freshPage).toHaveBeenCalledExactlyOnceWith('/today')
    // Nobody is signed in any more.
    freshPage.mockClear()
    localStorage.clear()
    back()
    expect(page.getSessionState().status).toBe('signedOut')
    await vi.waitFor(() => expect(freshPage).toHaveBeenCalledExactlyOnceWith('/sign-in'))
  })

  it('in another tab does it here too', async () => {
    const page = await signedIn()
    localStorage.clear()
    store(LANGUAGE)
    tellOtherTab()
    await vi.waitFor(() => expect(freshPage).toHaveBeenCalledExactlyOnceWith('/sign-in'))
    expect(page.getSessionState()).toEqual({ status: 'signedOut', reason: null })
    expect(page.stageOf(84).text).toBeNull()
  })

  it('that takes long lets the next one sign in, and gives them a new page then', async () => {
    const page = await signedIn()
    vi.stubGlobal('navigator', {
      ...navigator,
      locks: {
        request: async (_name: string, task: () => Promise<unknown>) => {
          await new Promise((resolve) => setTimeout(resolve, 10_000))
          return task()
        },
      },
    })
    const done = page.signOut()
    await vi.advanceTimersByTimeAsync(12_000)
    await done
    expect(freshPage).not.toHaveBeenCalled()
    const signedInAgain = page.startSession(tokensFor('ana'))
    await vi.advanceTimersByTimeAsync(12_000)
    await signedInAgain
    expect(freshPage).toHaveBeenCalledExactlyOnceWith('/today')
    expect(localStorage.getItem(SESSION)).toContain('refresh-ana')
  })

  it('cut short is finished by the next page opened', async () => {
    store({ ...LANGUAGE, ...UNSENT, ...TRACES })
    await load()
    expect(stored()).toEqual(LANGUAGE)
  })
})

it('ended by the student on another device, leaves nothing here either', async () => {
  const page = await signedIn()
  refreshed = () => Response.json({ type: 'session-ended', status: 401 }, { status: 401 })
  vi.setSystemTime(Date.now() + 3_600_000)
  const { api } = await import('../api/client')
  await api.GET('/me')
  await vi.waitFor(() => expect(freshPage).toHaveBeenCalledExactlyOnceWith('/sign-in'))
  expect(page.getSessionState()).toEqual({ status: 'signedOut', reason: null })
  expect(stored()).toEqual(LANGUAGE)
  // It is over there already: nothing to tell.
  expect(sent).not.toContain('/auth/sign-out')
})

describe('a session that ends by itself', () => {
  const unsent = () => {
    const { 'campuspulse.keptFor': note, ...rest } = stored()
    expect(note).toContain('"ana"')
    return rest
  }

  it('leaves what was not sent, and nothing else, on the same page', async () => {
    const page = await signedIn()
    await expire(page)
    expect(unsent()).toEqual({ ...LANGUAGE, ...UNSENT })
    expect(page.stageOf(84).text).toBe('My essay')
    expect(freshPage).not.toHaveBeenCalled()
  })

  it('gives it back to the same student', async () => {
    const page = await signedIn()
    await expire(page)
    await page.startSession(tokensFor('ana'))
    expect(page.getSessionState().status).toBe('signedIn')
    expect(stored()).toMatchObject(UNSENT)
    expect(stored()).not.toHaveProperty(['campuspulse.keptFor'])
    expect(page.stageOf(84).text).toBe('My essay')
    expect(freshPage).not.toHaveBeenCalled()
  })

  it('gives it back after the page was closed too', async () => {
    await expire(await signedIn())
    const page = await load()
    expect(unsent()).toEqual({ ...LANGUAGE, ...UNSENT })
    await page.startSession(tokensFor('ana'))
    expect(stored()).toMatchObject(UNSENT)
  })

  it('gives someone else a page and a browser with nothing of it', async () => {
    const page = await signedIn()
    await expire(page)
    await page.startSession(tokensFor('dan'))
    expect(stored()).toEqual({
      ...LANGUAGE,
      [SESSION]: JSON.stringify({ refreshToken: 'refresh-dan', userId: 'dan' }),
    })
    expect(page.stageOf(84).text).toBeNull()
    expect(page.getSessionState().status).toBe('signedOut')
    expect(freshPage).toHaveBeenCalledExactlyOnceWith('/today')
  })

  it('and after the page was closed, nothing of it either', async () => {
    await expire(await signedIn())
    const page = await load()
    await page.startSession(tokensFor('dan'))
    expect(page.getSessionState().status).toBe('signedIn')
    for (const key of Object.keys(UNSENT)) expect(localStorage.getItem(key)).toBeNull()
    expect(freshPage).not.toHaveBeenCalled()
  })

  it('in another tab keeps it here too', async () => {
    const page = await signedIn()
    localStorage.setItem(
      'campuspulse.keptFor',
      JSON.stringify({ userId: 'ana', since: Date.now() }),
    )
    localStorage.removeItem(SESSION)
    tellOtherTab()
    expect(page.getSessionState()).toEqual({ status: 'signedOut', reason: 'sessionExpired' })
    expect(unsent()).toEqual({ ...LANGUAGE, ...UNSENT })
    expect(page.stageOf(84).text).toBe('My essay')
    expect(freshPage).not.toHaveBeenCalled()
  })

  it('keeps it for a month', async () => {
    await expire(await signedIn())
    vi.setSystemTime(Date.now() + 31 * 86_400_000)
    await load()
    expect(stored()).toEqual(LANGUAGE)
  })
})

it('gives someone else who signed in in another tab a page of their own', async () => {
  const page = await signedIn()
  localStorage.setItem(SESSION, JSON.stringify({ refreshToken: 'refresh-dan', userId: 'dan' }))
  tellOtherTab()
  expect(freshPage).toHaveBeenCalledExactlyOnceWith('/today')
  expect(page.stageOf(84).text).toBe('My essay')
})
