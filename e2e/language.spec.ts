import { expect, openSignedIn, test } from './app.ts'

test('the account follows a language the student chooses, not the browser’s', async ({
  page,
  api,
}) => {
  api.me = { ...api.me, language: 'ro' }
  await openSignedIn(page, '/profile')
  const english = page.getByRole('radio', { name: 'English' })
  await expect(english).toBeChecked()
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  expect(api.writes).toEqual([])

  await page.getByRole('radio', { name: 'Română' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible()
  // The account has it already.
  expect(api.writes).toEqual([])
  await english.click()
  await expect.poll(() => api.me.language).toBe('en')
  expect(api.writes).toEqual(['PUT /me/language'])
})
