import { createHash } from 'node:crypto'
import type { Page } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'

/** Campus Virtual, as this build was made for: nothing of it is ever asked here. */
const CAMPUS_VIRTUAL = 'https://cv.upt.ro'
const TOKEN = '0123456789abcdef'.repeat(2)
const md5 = (text: string) => createHash('md5').update(text).digest('hex')

/** Its launch page answers with a link that the browser opens on the callback route; `signIn`: after a
 * page of its own; `lost`: the browser stopped the worker that kept the answer. */
async function campusVirtual(
  page: Page,
  app: string,
  { signIn, lost = false }: { signIn: boolean; lost?: boolean },
) {
  let isSignedIn = !signIn
  await page.context().route(`${CAMPUS_VIRTUAL}/**`, (route) => {
    const url = new URL(route.request().url())
    if (!isSignedIn) {
      isSignedIn = true
      return route.fulfill({
        contentType: 'text/html',
        body: `<title>Sign in</title><a href="${url.href.replaceAll('&', '&amp;')}">Sign in</a>`,
      })
    }
    if (lost)
      return route.fulfill({
        status: 302,
        headers: { Location: `${app}/campus-virtual-answer#kept` },
      })
    const site = md5(CAMPUS_VIRTUAL + url.searchParams.get('passport'))
    const link = `web+campuspulse://token=${btoa(`${site}:::${TOKEN}`)}`
    const answer = `${app}/campus-virtual/callback#u=${encodeURIComponent(link)}`
    return route.fulfill({ status: 302, headers: { Location: answer } })
  })
}

test.describe('connecting Campus Virtual', () => {
  // The worker that takes its answer is part of it.
  test.use({ serviceWorkers: 'allow' })
  test.beforeEach(async ({ page, api, isMobile, browserName }) => {
    test.skip(
      isMobile || browserName === 'webkit',
      'A phone’s browser and Safari can’t take Campus Virtual’s answer.',
    )
    api.accessEnded = true
    // The browser has been asked about our links before.
    await page.addInitScript(() => {
      if ((globalThis as { origin?: string }).origin !== 'null')
        localStorage.setItem('campuspulse.campusVirtualHandlerOffered', '1')
    })
  })

  /** Every address the tab showed. */
  const addresses = (page: Page) => {
    const seen: string[] = []
    page.on('framenavigated', (frame) => seen.push(frame.url()))
    return seen
  }

  test('without a page in between, the app stays where it is', async ({ page, api, baseURL }) => {
    await campusVirtual(page, baseURL!, { signIn: false })
    await openSignedIn(page, '/courses')
    const seen = addresses(page)
    await page.evaluate('window.stayed = true')
    await page.getByRole('button', { name: 'Connect again' }).click()
    await expect(page.getByText(/^Campus Virtual is connected/)).toBeVisible()
    expect(api.access).toBe(TOKEN)
    await expect(page).toHaveURL(/\/courses$/)
    expect(await page.evaluate('window.stayed')).toBe(true)
    expect(seen.filter((address) => address.includes('#u='))).toEqual([])
  })

  test('after a sign-in there, its answer isn’t in the address of the page', async ({
    page,
    api,
    baseURL,
  }) => {
    await campusVirtual(page, baseURL!, { signIn: true })
    await openSignedIn(page, '/courses')
    const seen = addresses(page)
    await page.getByRole('button', { name: 'Connect again' }).click()
    await page.getByRole('link', { name: 'Sign in' }).click()
    await expect(page.getByText(/^Campus Virtual is connected/)).toBeVisible()
    expect(api.access).toBe(TOKEN)
    await expect(page).toHaveURL(/\/courses$/)
    expect(seen.filter((address) => address.includes('#u='))).toEqual([])
    // The page is the app's own worker's, as any other: how it hears of a new version.
    expect(
      await page.evaluate('navigator.serviceWorker.controller?.scriptURL ?? ""'),
    ).not.toContain('answer.js')
  })

  test('an answer that got lost on the way is said', async ({ page, api, baseURL }) => {
    await campusVirtual(page, baseURL!, { signIn: true, lost: true })
    await openSignedIn(page, '/courses')
    await page.getByRole('button', { name: 'Connect again' }).click()
    await page.getByRole('link', { name: 'Sign in' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(api.access).toBe(null)
    await expect(page).toHaveURL(/\/profile$/)
  })
})
