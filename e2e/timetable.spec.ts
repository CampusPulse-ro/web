import { expect, openSignedIn, test } from './app.ts'
import { inBreak } from './data.ts'

test('without UPT linked, Courses shows the timetable’s subjects and their next class', async ({
  page,
  api,
}) => {
  api.me = {
    ...api.me,
    uptLinked: false,
    identities: api.me.identities.filter(({ provider }) => provider === 'email'),
  }
  await openSignedIn(page, '/courses')
  const main = page.locator('#main')
  await expect(main.getByRole('button', { name: 'Link UPT account' })).toBeVisible()
  const subjects = page.getByRole('region', { name: 'Your subjects, from the timetable' })
  await expect(subjects.getByRole('link')).toHaveCount(2)
  const dsa = subjects.getByRole('link', { name: /^Distributed systems and algorithms/ })
  await expect(dsa).toContainText('B515')
  await dsa.click()
  await expect(page).toHaveURL(/\/today\?day=2026-12-15/)
})

test('a week in a break leads to the one in which classes start again', async ({ page, api }) => {
  api.semester = inBreak
  await openSignedIn(page, '/week?week=2026-12-21')
  await page.getByRole('button', { name: 'Go to that week' }).click()
  await expect(page).toHaveURL(/week=2027-01-04/)
  await expect(page.getByRole('heading', { level: 1, name: 'Week 12' })).toBeVisible()
})
