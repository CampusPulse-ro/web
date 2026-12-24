import { expect, openSignedIn, test } from './app.ts'
import { classes, cls, inBreak, NOW, semester } from './data.ts'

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

test('of two classes at the same time, Today names both', async ({ page, api }) => {
  api.classes = [...classes, cls('2026-12-15', ['14:00', '16:00'], 'STQ', 'project', 'B418')]
  // Ten minutes before.
  await page.clock.setFixedTime(new Date(`${NOW.toISOString().slice(0, 10)}T11:50:00Z`))
  await openSignedIn(page, '/today')
  const card = page.getByRole('article')
  await expect(card).toContainText('B515')
  await expect(card).toContainText('At the same time: 14:00 STQ in B418')
})

test('after the last teaching week, a day without classes isn’t called free', async ({
  page,
  api,
}) => {
  api.semester = { ...semester, weeks: semester.weeks.slice(0, 11), todayWeek: null }
  api.classes = []
  await openSignedIn(page, '/today')
  const card = page.getByRole('article')
  await expect(card).toContainText('No classes today')
  await expect(card).toContainText("CampusPulse doesn't have your exam dates.")
  await expect(card).not.toContainText('free')
})
