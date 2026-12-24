import { expect, openSignedIn, test } from './app.ts'
import { announcements, NOW } from './data.ts'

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
  await expect(soon).toContainText('Nothing due in the saved copy.')
  await expect(soon).not.toContainText('Add a deadline')
  if (!isMobile) {
    await page.goto('/week')
    const due = page.getByRole('region', { name: 'Due this week' })
    await expect(due).toContainText("Campus Virtual isn't answering", { timeout: 20_000 })
    await expect(due).toContainText('Nothing due in the saved copy.')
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

test('what is late since the start of the semester stays, and the course shows what comes', async ({
  page,
  api,
}) => {
  const [report] = api.cvDeadlines
  const from: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/campus-virtual/deadlines')) from.push(url.searchParams.get('from')!)
  })
  const old = new Date(NOW.getTime() - 60 * 86_400_000).toISOString()
  api.cvDeadlines = [{ ...report, id: -7, cmid: 77, activityName: 'Essay', dueAt: old }, report]
  await openSignedIn(page, '/deadlines')
  const late = page.getByRole('region', { name: /^Overdue/ })
  await expect(late.getByRole('button', { name: /^Essay/ })).toBeVisible()
  expect(from.sort()[0]).toBe(`${api.semester.weeks[0].startsOn}T00:00:00.000Z`)
  await page.goto('/courses')
  await expect(page.locator('#main [data-origin-key="course:3"]')).toContainText('Lab 4 report')
})

test('the announcements say when there are older ones', async ({ page, api }) => {
  api.news = announcements(3, true)
  await openSignedIn(page, '/courses')
  await page.getByRole('button', { name: /^Announcements/ }).click()
  await expect(page.getByText('News 3')).toBeVisible()
  await expect(page.getByText('Older ones are on Campus Virtual.')).toBeVisible()
})
