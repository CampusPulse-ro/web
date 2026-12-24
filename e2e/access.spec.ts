import { expect, openSignedIn, test } from './app.ts'
import { NOW } from './data.ts'

test('when access has ended, it says so where the data is, and shows what was saved', async ({
  page,
  api,
  isMobile,
}) => {
  // A phone's browser can't take Campus Virtual's answer (`canConnectHere`).
  if (isMobile) await page.addInitScript('delete Navigator.prototype.registerProtocolHandler')
  await openSignedIn(page, '/courses')
  const course = page.locator('#main [data-origin-key="course:3"]')
  await expect(course).toBeVisible()

  api.accessEnded = true
  await page.clock.setFixedTime(new Date(NOW.getTime() + 5 * 60_000))
  await page.goto('/courses')
  await expect(page.getByText(/access ended on .+\. What you see is from/)).toBeVisible()
  await expect(course).toBeVisible()
  // Never opened before: there is nothing saved to show.
  await page.goto('/courses/3')
  await expect(page.getByText(/access ended on .+\. Connect again to see this\./)).toBeVisible()

  // An activity opened by its address says the same, not that it is gone.
  await page.goto('/courses/3?open=cm:301')
  const activity = page.locator('[data-panel], [data-activity-frame]')
  await expect(activity.getByText(/access ended on .+\. Connect again to see this\./)).toBeVisible()

  // The notification leads to connecting, or to Profile in a browser that can't connect.
  await page.goto('/today')
  await page.getByRole('button', { name: /^Notifications/ }).click()
  // The row in the inbox: Today says it too.
  await page.getByRole('button', { name: /^Campus Virtual access ended/ }).click()
  const connects = await page.evaluate<boolean>("'registerProtocolHandler' in navigator")
  await expect(
    !connects
      ? page.getByRole('heading', { level: 1, name: 'Profile' })
      : page.getByRole('dialog', { name: 'Connect Campus Virtual' }),
  ).toBeVisible()
})

test('Profile says until when Campus Virtual is connected', async ({ page }) => {
  await openSignedIn(page, '/profile')
  await expect(page.getByText(/^Until .+ at the latest$/)).toBeVisible()
})
