import type { Page } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'

/** Opens the questionnaire and answers its first page; the second is only for "Yes". */
async function answer(page: Page, went: 'Yes' | 'No') {
  await openSignedIn(page, '/courses/3?open=cm:203')
  await page.getByRole('button', { name: 'Answer', exact: true }).click()
  await page.getByRole('radio', { name: went }).check()
  await page.getByRole('button', { name: 'Next page' }).click()
}
async function send(page: Page) {
  await page.getByRole('button', { name: 'Send answers' }).click()
  const dialog = page.getByRole('dialog', { name: /^Send/ })
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await dialog.getByRole('button', { name: 'Send answers' }).click()
}

test('a questionnaire whose last pages aren’t for the student ends before them', async ({
  page,
  api,
}) => {
  await answer(page, 'No')
  await expect(
    page.getByRole('heading', { name: 'That was the last question for you' }),
  ).toBeFocused()
  await page.getByRole('button', { name: 'Previous page' }).click()
  await expect(page.getByRole('heading', { name: 'Page 1' })).toBeFocused()
  await page.getByRole('radio', { name: 'No' }).check()
  await page.getByRole('button', { name: 'Next page' }).click()
  await send(page)
  await expect(page.getByText('Your answers were sent.').first()).toBeVisible()
  expect(api.response?.status).toBe('sent')
})

test('says when Campus Virtual shows other answers than were sent', async ({ page, api }) => {
  api.survey = 'showsOthers'
  await answer(page, 'Yes')
  await page.getByRole('textbox', { name: /What was missing/ }).fill('More time')
  await send(page)
  const said = page.getByRole('alert')
  await expect(said).toContainText('Campus Virtual shows something else for question 2.')
  await expect(said.getByRole('link')).toHaveAttribute('href', /questionnaire\/view\.php\?id=203/)
})

test('answers that weren’t sent before it closed can still be read', async ({ page, api }) => {
  api.survey = 'closes'
  await answer(page, 'Yes')
  await page.getByRole('textbox', { name: /What was missing/ }).fill('More time')
  await send(page)
  await expect(page.getByRole('alert')).toContainText('Nothing was sent. Closed on 15 December')
  // Also after a reload: this browser has the only copy.
  await page.reload()
  await expect(page.getByText(/weren't sent before the questionnaire closed/)).toBeVisible()
  await page.getByRole('button', { name: 'See what you had answered' }).click()
  await expect(page.getByText('More time')).toBeVisible()
})
