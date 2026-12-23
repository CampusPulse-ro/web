import type { Page } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'

/** The notifications, open on `address`: what only they have. */
async function openInbox(page: Page, address: string) {
  await openSignedIn(page, address)
  await page.getByRole('button', { name: /^Notifications/ }).click()
  const link = page.getByRole('link', { name: 'Notification settings' })
  await expect(link).toBeVisible()
  return link
}
/** Would a tap on Profile's switch reach it? Not when something lies over the page. */
const reachesProfile = (page: Page) =>
  page.getByRole('switch', { name: /^Grades/ }).click({ trial: true })

test('a page asked for from the notifications is not under them', async ({ page, isMobile }) => {
  const link = await openInbox(page, '/today')
  await link.click()
  await expect(page).toHaveURL(/\/profile/)
  await reachesProfile(page)
  if (!isMobile) return expect(link).toBeVisible()

  // The phone's screen is gone, and Back returns to it.
  await expect(link).toBeHidden()
  await expect(page.locator('#main')).toBeFocused()
  await page.goBack()
  await expect(link).toBeVisible()
  await expect(page).toHaveURL(/\/today/)
})

test('they stay when the link leads to the page they are beside', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone has no bell on Profile.')
  const link = await openInbox(page, '/profile')
  await link.click()
  await expect(page).toHaveURL(/\/profile\?open=notifications/)
  await expect(link).toBeVisible()
})

test('in a middle-sized window they wait on the shelf meanwhile', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The window is made narrower.')
  await page.setViewportSize({ width: 820, height: 900 })
  const link = await openInbox(page, '/today')
  await link.click()
  await reachesProfile(page)
  await expect(link).toBeHidden()
  await expect(page.locator('#main')).toBeFocused()
  await page.getByRole('button', { name: 'Restore Notifications' }).click()
  await expect(link).toBeVisible()
})
