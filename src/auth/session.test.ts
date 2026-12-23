import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const KEY = 'campuspulse.session'
const session = (refreshToken: string) => JSON.stringify({ refreshToken, userId: 'a-student' })

let release = () => {}
let sent: string[] = []

beforeEach(() => {
  vi.resetModules()
  localStorage.setItem(KEY, session('first'))
  // A refresh in another tab holds the lock, for as long as the API takes to answer it.
  let line: Promise<unknown> = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal('navigator', {
    ...navigator,
    onLine: true,
    locks: {
      request: (_name: string, task: () => Promise<unknown>) => {
        const run = line.then(task)
        line = run.catch(() => undefined)
        return run
      },
    },
  })
  sent = []
  vi.stubGlobal('fetch', async (request: Request) => {
    sent.push(`${new URL(request.url).pathname} ${await request.text()}`)
    return new Response(null, { status: 204 })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('forgets the session at once when signing out, however long the lock is held', async () => {
  const { signOut } = await import('./session')
  const done = signOut()
  expect(localStorage.getItem(KEY)).toBeNull()
  release()
  await done
  expect(sent).toEqual(['/auth/sign-out {"refreshToken":"first"}'])
})

it('forgets and revokes the newer one too, when a refresh wrote it meanwhile', async () => {
  const { signOut } = await import('./session')
  const done = signOut()
  localStorage.setItem(KEY, session('second'))
  release()
  await done
  expect(localStorage.getItem(KEY)).toBeNull()
  expect(sent).toEqual(['/auth/sign-out {"refreshToken":"second"}'])
})
