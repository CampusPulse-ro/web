import { expect, openSignedIn, test } from './app.ts'

test('ticks a deadline off, takes it back, and adds one', async ({ page, api }) => {
  await openSignedIn(page, '/deadlines')
  const poster = page.getByRole('checkbox', { name: 'Print the poster' })
  await poster.click()
  await expect(page.getByText(/Print the poster.? is done/)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(poster).not.toBeChecked()

  await page.getByRole('button', { name: /^Add/ }).click()
  await page.getByLabel('Title').fill('Return the books')
  await page.getByRole('dialog').getByRole('button', { name: 'Add deadline' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('checkbox', { name: 'Return the books' })).toBeVisible()

  const id = api.deadlines[0].id
  expect(api.writes).toEqual([
    `PATCH /me/deadlines/${id}`,
    `PATCH /me/deadlines/${id}`,
    'POST /me/deadlines',
  ])
})
