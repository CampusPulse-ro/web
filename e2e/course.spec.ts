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
  const scrolled = await page.evaluate('window.scrollY')
  await row.click()
  const title = page.getByRole('heading', { level: 2, name: 'Lab 4 report' })
  await expect(title).toBeVisible()
  await expect(title).toBeFocused()

  // A panel beside the page on the desktop, a screen over it on the phone.
  if (isMobile) await page.goBack()
  else await page.keyboard.press('Escape')
  await expect(title).toBeHidden()
  await expect(row).toBeFocused()
  const seen: unknown[] = []
  for (let i = 0; i < 12; i++) {
    seen.push(await page.evaluate('window.scrollY'))
    await page.waitForTimeout(80)
  }
  console.log(`SCROLL wanted ${String(scrolled)} saw ${seen.join(' ')}`)
  expect(seen.at(-1)).toBe(scrolled)

  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Courses' })).toBeVisible()
  await expect(card).toBeFocused()
})
