import { expect, openSignedIn, test } from './app.ts'

test('opens a course and an activity, and Back gives the place and the focus back', async ({
  page,
  isMobile,
}) => {
  await openSignedIn(page, '/courses')
  const card = page.locator('#main [data-origin-key="course:3"]')
  await card.click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Distributed systems')

  // Up next names it too, further up.
  const row = page.locator('#item-84')
  await row.scrollIntoViewIfNeeded()
  // The place at the press itself: while the page is still arriving it can cover the row, and
  // Playwright then scrolls again, to another place, before it clicks (#255).
  await page.evaluate(
    'addEventListener("pointerdown", () => (window.pressedAt = window.scrollY), true)',
  )
  await row.click()
  const scrolled = await page.evaluate('window.pressedAt')
  const title = page.getByRole('heading', { level: 2, name: 'Lab 4 report' })
  await expect(title).toBeVisible()
  await expect(title).toBeFocused()

  // A panel beside the page on the desktop, a screen over it on the phone.
  if (isMobile) await page.goBack()
  else await page.keyboard.press('Escape')
  await expect(title).toBeHidden()
  await expect(row).toBeFocused()
  expect(await page.evaluate('window.scrollY')).toBe(scrolled)

  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Courses' })).toBeVisible()
  await expect(card).toBeFocused()
})
