import { expect, openSignedIn, test } from './app.ts'
import { semester } from './data.ts'
import { SEMESTER_2 } from './semesters.ts'

test.beforeEach(({ api }) => {
  api.offersSubjects = true
})

test('a semester whose subjects aren’t chosen says so on the week, until the student answers', async ({
  page,
  api,
}) => {
  api.semesters.chooseSubjects = true
  await openSignedIn(page, '/week')
  const missing = page.getByText(/^Your optional subjects and lab times for this semester/)
  await expect(missing).toBeVisible()
  await page.getByRole('link', { name: 'Choose them' }).click()
  // Taking none is an answer too.
  await page.getByRole('button', { name: 'I take none' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^Week 12/ })).toBeVisible()
  await expect(missing).toBeHidden()
  expect(api.writes).toEqual([`PUT /me/semesters/${semester.id}/subjects-answered`])
})

test('the coming semester is set up from Profile, and this one stays as it is', async ({
  page,
  api,
}) => {
  const [robotics] = api.semesters.here
  api.semesters.chosen.set(robotics.id, robotics.offers[0].id)
  api.semesters.coming = 'needsGroup'
  await openSignedIn(page, '/profile')
  await expect(page.getByText('Semester 2, from 22 February')).toBeVisible()
  await page.getByRole('link', { name: /^Pick my group/ }).click()

  // The suggested group is offered, never chosen by itself.
  await expect(page.getByText('Your timetable until then stays as it is.')).toBeVisible()
  const suggested = page.getByRole('region', { name: 'Is this your group in semester 2?' })
  await expect(suggested).toContainText('3.1')
  expect(api.writes).toEqual([])
  await suggested.getByRole('button', { name: 'Yes, this is my group' }).click()

  await expect(page.getByText('Semester 2 · Step 3 of 3')).toBeVisible()
  await page.getByRole('switch', { name: /^Optical systems/ }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('Semester 2 is set up')).toBeVisible()
  const [optical] = api.semesters.there
  expect(api.writes).toEqual([
    'PUT /me/settings',
    `PUT /me/subjects/${optical.id}`,
    `PUT /me/semesters/${SEMESTER_2}/subjects-answered`,
  ])
  // What was chosen for this semester is still chosen.
  expect([...api.semesters.chosen.keys()]).toEqual([robotics.id, optical.id])
  await expect(page.getByText('Not chosen yet')).toBeHidden()
})

test('the week goes on into the coming semester, and speaks of that one there', async ({
  page,
  api,
}) => {
  api.semesters.coming = 'needsSubjects'
  await openSignedIn(page, '/week')
  const asks = page.getByText('Semester 2 starts on 22 February. Choose its optional subjects')
  await expect(page.getByRole('heading', { level: 1, name: /^Week 12/ })).toBeVisible()
  await expect(asks).toBeHidden()
  // A week between the two says when classes start again.
  await page.goto('/week?week=2027-02-01')
  await expect(page.getByText(/^Classes start again on .*22 February\.$/)).toBeVisible()
  await page.getByRole('button', { name: 'Go to that week' }).click()
  await expect(page).toHaveURL(/week=2027-02-22/)
  await expect(asks).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next week' })).toBeEnabled()
  await page.getByRole('link', { name: 'Choose them' }).click()
  await expect(page).toHaveURL(/\/profile\/subjects\?semester=/)
  await expect(page.getByRole('switch', { name: /^Optical systems/ })).toBeVisible()
})

test('who does nothing until March is asked from two weeks before the semester, until they answer', async ({
  page,
  api,
}) => {
  const ahead = page.getByText('Semester 2 starts on 22 February. Choose its optional subjects')
  const missing = page.getByText(/^Your optional subjects and lab times for this semester/)
  const on = async (day: string) => {
    await page.clock.setFixedTime(new Date(`${day}T09:00:00Z`))
    // Not what the last visit left on this device: it was weeks ago.
    await page.evaluate(() => localStorage.removeItem('campuspulse.queryCache'))
    await page.goto('/week')
    await expect(page.getByRole('button', { name: 'Next week' })).toBeVisible()
  }
  api.semesters.coming = 'needsSubjects'
  await openSignedIn(page, '/week')
  await expect(page.getByRole('heading', { level: 1, name: /^Week 12/ })).toBeVisible()
  await expect(ahead).toBeHidden()

  // The exams: the last classes are over, and nothing is asked yet.
  api.semesters.firstIsOver = true
  await on('2027-01-27')
  await expect(page.getByRole('heading', { level: 1, name: /25\s?–\s?29 January/ })).toBeVisible()
  await expect(ahead.or(missing)).toBeHidden()
  await expect(page.getByText("CampusPulse doesn't have your exam dates.")).toBeVisible()
  // Its own weeks ask at any time.
  await page.getByRole('button', { name: 'Go to that week' }).click()
  await expect(ahead).toBeVisible()

  await on('2027-02-10')
  await expect(ahead).toBeVisible()
  await on('2027-03-03')
  await expect(missing).toBeVisible()
  await expect(ahead).toBeHidden()
  await page.getByRole('link', { name: 'Choose them' }).click()
  await page.getByRole('button', { name: 'I take none' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^Week \d+$|March/ })).toBeVisible()
  await expect(missing).toBeHidden()
  expect(api.writes).toEqual([`PUT /me/semesters/${SEMESTER_2}/subjects-answered`])
})

test('a notice about the subjects opens the step of the semester that needs them', async ({
  page,
  api,
}) => {
  await openSignedIn(page, '/today')
  await expect(page.getByRole('heading', { level: 1, name: /15 December/ })).toBeVisible()
  // Semester 2 is imported while the app is open: what it read before doesn't know of it.
  api.semesters.coming = 'needsSubjects'
  api.semesters.notice = true
  await page.getByRole('button', { name: /^Notifications/ }).click()
  await page.getByRole('button', { name: /^Choose your subjects for semester 2/ }).click()
  await expect(page).toHaveURL(new RegExp(`/profile/subjects\\?semester=${SEMESTER_2}`))
  // A tap reaches it: on the phone too the notifications don't lie over it.
  await page.getByRole('switch', { name: /^Optical systems/ }).click({ trial: true })
})
