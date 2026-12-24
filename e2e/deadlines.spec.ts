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

test('Week counts Campus Virtual’s work too, and opens it there', async ({
  page,
  api,
  isMobile,
}) => {
  test.skip(isMobile, 'Only a wide window has room for it.')
  api.deadlines = []
  await openSignedIn(page, '/week')
  const due = page.getByRole('region', { name: 'Due this week' })
  await due.getByRole('button', { name: /Lab 4 report/ }).click()
  await expect(page.getByRole('region', { name: 'Lab 4 report' })).toBeVisible()
  await page.goto('/week?week=2027-01-11')
  const later = page.getByRole('region', { name: 'Due that week' })
  await expect(later).toContainText('Nothing is due that week.')
})

test('"nothing due" is said only after Campus Virtual was read', async ({
  page,
  api,
  isMobile,
}) => {
  api.deadlines = []
  api.cvDeadlines = []
  await openSignedIn(page, '/today')
  const soon = page.getByRole('region', { name: 'Due soon' })
  await expect(soon).toContainText('Nothing due. Add a deadline')

  // A copy from the day before, and Campus Virtual doesn't answer.
  api.timelineDown = true
  await page.clock.setFixedTime(new Date(NOW.getTime() + 86_400_000))
  await page.reload()
  await expect(soon).toContainText("Campus Virtual isn't answering", { timeout: 20_000 })
  await expect(soon).toContainText('Nothing was due in what was saved.')
  await expect(soon).not.toContainText('Add a deadline')
  if (!isMobile) {
    await page.goto('/week')
    const due = page.getByRole('region', { name: 'Due this week' })
    await expect(due).toContainText("Campus Virtual isn't answering", { timeout: 20_000 })
    await expect(due).toContainText('Nothing was due in what was saved.')
  }
})

test('with all of the student’s own done, the rest isn’t "done" unread', async ({ page, api }) => {
  api.deadlines = api.deadlines.map((deadline) => ({ ...deadline, done: true }))
  api.accessEnded = true
  await openSignedIn(page, '/deadlines')
  await expect(page.getByText(/^Your Campus Virtual access ended/)).toBeVisible()
  await expect(page.getByText('Nothing due among your own deadlines.')).toBeVisible()
  await expect(page.getByText("Everything's done.")).toHaveCount(0)
})
