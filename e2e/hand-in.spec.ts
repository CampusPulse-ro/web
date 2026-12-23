import { expect, openSignedIn, test } from './app.ts'

test('hands in text only once it is confirmed', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  await page.getByLabel('Your text').fill('Replication keeps copies in step.')
  const handIn = page.getByRole('button', { name: 'Hand in', exact: true })

  await handIn.click()
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(api.writes).toEqual([])

  await handIn.click()
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/^Handed in, /)).toBeVisible()
  expect(api.handedIn).toBe('Replication keeps copies in step.')
  expect(api.writes).toEqual(['PUT /me/campus-virtual/courses/3/assignments/41/submission'])
})
