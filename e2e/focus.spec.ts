import type { Locator } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'

/** Presses it with the keyboard: what comes up has to take the focus itself. */
async function press(control: Locator, key = 'Enter') {
  await control.focus()
  await control.page().keyboard.press(key)
}

test('going to another page puts the focus on its title', async ({ page }) => {
  await openSignedIn(page, '/today')
  const to = (name: string) => page.getByRole('link', { name, exact: true }).first()
  await press(to('Courses'))
  await expect(page.getByRole('heading', { level: 1, name: 'Courses' })).toBeFocused()
  await press(to('Week'))
  await expect(page.getByRole('heading', { level: 1, name: /^Week/ })).toBeFocused()
})

test('signing out puts the focus on “Sign in”, and says so in the tab', async ({ page }) => {
  await openSignedIn(page, '/profile')
  await press(page.getByRole('button', { name: 'Sign out', exact: true }))
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeFocused()
  await expect(page).toHaveTitle(/^Sign in/)
})

test('handing in keeps the focus with what happens', async ({ page }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  await page.getByLabel('Your text').fill('Replication keeps copies in step.')
  const handIn = page.getByRole('button', { name: 'Hand in', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await press(handIn)
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(handIn).toBeFocused()

  await press(handIn)
  await press(dialog.getByRole('button', { name: 'Hand in' }))
  await expect(page.getByText(/^Handed in, /)).toBeFocused()
})

test('a row opened with the keyboard takes the focus along, and Escape brings it back', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'On a phone it opens as a screen of its own.')
  await openSignedIn(page, '/deadlines')
  const row = page.getByRole('button', { name: /^Lab 4 report/ })
  const title = page.getByRole('heading', { level: 2, name: 'Lab 4 report' })
  await press(row)
  await expect(title).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(row).toBeFocused()
  // Already open beside it: there again.
  await press(row)
  await expect(title).toBeFocused()

  await page.goto('/messages')
  const chat = page.getByRole('button', { name: /^Teodora Testescu/ })
  await press(chat)
  await expect(page.getByRole('heading', { level: 2, name: /^Teodora Testescu/ })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(chat).toBeFocused()
})

test('with the mouse, a row opened beside the list leaves the focus in the list', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'On a phone it opens as a screen of its own.')
  await openSignedIn(page, '/deadlines')
  const row = page.getByRole('button', { name: /^Lab 4 report/ })
  await row.click()
  await expect(page.getByRole('heading', { level: 2, name: 'Lab 4 report' })).toBeVisible()
  await expect(row).toBeFocused()
})

test('nothing under a maximised panel can be reached', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone has no maximised panels.')
  await openSignedIn(page, '/courses/3?open=cm:84')
  const panel = page.getByRole('region', { name: 'Lab 4 report' })
  await press(panel.getByRole('button', { name: 'Maximise' }))
  await expect(page.locator('#main')).toHaveAttribute('inert', '')
  await press(panel.getByRole('button', { name: 'Restore' }))
  await expect(page.locator('#main')).not.toHaveAttribute('inert')

  // Another page is not hidden by it: it goes back to its place beside.
  await press(panel.getByRole('button', { name: 'Maximise' }))
  await press(page.getByRole('link', { name: 'Week', exact: true }).first())
  await expect(page.getByRole('heading', { level: 1, name: /^Week/ })).toBeFocused()
  await expect(panel.getByRole('button', { name: 'Maximise' })).toBeVisible()
})

test('F6 goes between a list and what is open beside it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'On a phone it opens as a screen of its own.')
  await openSignedIn(page, '/deadlines')
  await page.getByRole('button', { name: /^Lab 4 report/ }).click()
  const title = page.getByRole('heading', { level: 2, name: 'Lab 4 report' })
  await expect(title).toBeVisible()
  await page.keyboard.press('F6')
  await expect(title).toBeFocused()
  await page.keyboard.press('F6')
  await expect(page.getByRole('heading', { level: 1, name: 'Deadlines' })).toBeFocused()
  await page.keyboard.press('Shift+F6')
  await expect(title).toBeFocused()
})

test('the week’s keys work on the week, and a letter only on its controls', async ({ page }) => {
  await openSignedIn(page, '/today')
  await press(page.getByRole('link', { name: 'Week', exact: true }).first())
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(heading).toContainText('Week 13')
  await page.keyboard.press('t')
  await expect(heading).toContainText('Week 13')
  await press(page.getByRole('button', { name: 'Previous week' }), 't')
  await expect(heading).toContainText('Week 12')
  await press(page.getByRole('link', { name: 'Week', exact: true }).first(), 'ArrowRight')
  await expect(heading).toContainText('Week 12')
})
