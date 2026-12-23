import { expect, openSignedIn, test } from './app.ts'

test('unlinks UPT once it is confirmed', async ({ page, api }) => {
  await openSignedIn(page, '/profile')
  await page.getByRole('button', { name: 'Unlink', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Unlink your UPT account?' })
  expect(api.writes).toEqual([])
  await dialog.getByRole('button', { name: 'Unlink' }).click()
  await expect(page.getByText('Your UPT account is unlinked.')).toBeVisible()
  await expect(dialog).toBeHidden()
})

test('unlinks UPT with a code when the API asks for one', async ({ page, api }) => {
  api.unlinkNeedsCode = true
  await openSignedIn(page, '/profile')
  await page.getByRole('button', { name: 'Unlink', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Unlink your UPT account?' })
  await dialog.getByRole('button', { name: 'Unlink' }).click()
  // Says where the code would go, and sends it only when asked to.
  await expect(dialog.getByText('a***@old.example')).toBeVisible()
  expect(api.writes).toEqual(['DELETE /me/identities/upt-microsoft'])
  await dialog.getByRole('button', { name: 'Send code' }).click()

  const code = dialog.locator('input[autocomplete="one-time-code"]')
  await code.fill('000000')
  await expect(dialog.getByText(/^That code isn't right/)).toBeVisible()
  await code.fill('123456')
  await expect(page.getByText('Your UPT account is unlinked.')).toBeVisible()
  await expect(dialog).toBeHidden()
})
