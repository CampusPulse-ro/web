import { expect, test } from './app.ts'

test('signs in with a code from an email', async ({ page, api }) => {
  await page.goto('/week')
  await page.getByRole('button', { name: 'Continue with email' }).click()
  await page.getByLabel('Email', { exact: true }).fill('ana.test@example.com')
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')
  // On to the page asked for.
  await expect(page.getByRole('heading', { level: 1, name: 'Week 12' })).toBeVisible()
  await expect(page).toHaveURL(/\/week/)
  expect(api.writes).toEqual([])
})
