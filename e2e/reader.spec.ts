import type { Page } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'

/** What a screen reader is told without the focus moving. */
const said = (page: Page) => page.locator('#cp-announce')

test('another week or day is said, and the week’s classes are grouped by day', async ({ page }) => {
  await openSignedIn(page, '/week')
  const day = page.getByRole('group', { name: 'Tuesday 15 December, today' })
  await expect(day.getByRole('button').first()).toBeVisible()
  await expect(page.getByRole('group', { name: /^Friday 18 December, no classes$/i })).toHaveCount(
    1,
  )
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(said(page)).toHaveText(/^Week 13, 21\s?–\s?25 December$/)

  await page.goto('/today')
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(said(page)).toHaveText('Wednesday 16 December')
})

test('the word count is said only near the limit, when typing pauses', async ({ page }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  const text = page.getByLabel('Your text')
  await text.fill('one two three')
  await page.waitForTimeout(2000)
  await expect(said(page)).toHaveCount(0)
  await text.fill('word '.repeat(49))
  await expect(said(page)).toHaveText('49 of 50 words')
})

test('a class’s details start on its subject', async ({ page, isMobile }) => {
  test.skip(isMobile, 'On a phone they are a sheet, which starts on its own title.')
  await openSignedIn(page, '/week')
  const day = page.getByRole('group', { name: 'Tuesday 15 December, today' })
  await day.getByRole('button').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByRole('heading', { level: 2 }).first()).toBeFocused()
})
