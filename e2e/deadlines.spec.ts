import { expect, openSignedIn, test } from './app.ts'
import { NOW } from './data.ts'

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

test('a lot of late work doesn’t hide what is due next', async ({ page, api }) => {
  const [poster] = api.deadlines
  const day = 86_400_000
  for (let i = 1; i <= 5; i++)
    api.deadlines.push({
      ...poster,
      id: poster.id.replace(/..$/, `3${i}`),
      title: `Late ${i}`,
      dueAt: new Date(NOW.getTime() - i * day).toISOString(),
    })
  await openSignedIn(page, '/deadlines')
  const late = page.getByRole('region', { name: /^Overdue/ })
  const titles = late.getByRole('checkbox')
  await expect(titles).toHaveCount(3)
  await expect(late.getByRole('checkbox', { name: 'Late 1' })).toBeVisible()
  await expect(late.getByRole('checkbox', { name: 'Late 4' })).toHaveCount(0)

  await late.getByRole('button', { name: 'Show all 5' }).click()
  await expect(titles).toHaveCount(5)
  await late.getByRole('button', { name: 'Show fewer' }).click()
  await expect(titles).toHaveCount(3)
  // One done: the next one takes its place.
  await late.getByRole('checkbox', { name: 'Late 1' }).click()
  await expect(late.getByRole('checkbox', { name: 'Late 4' })).toBeVisible()
})
