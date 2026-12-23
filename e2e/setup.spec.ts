import { expect, openSignedIn, test } from './app.ts'

test('sets up a timetable that was not there yet a moment ago', async ({ page, api }) => {
  api.hasGroup = false
  api.timetableLoaded = false
  const noSemester = page.getByRole('heading', { name: 'No timetable this semester yet' })

  // The start of a semester: the student is early, looks, and the timetable is loaded meanwhile.
  await openSignedIn(page, '/today')
  const setUp = page.getByRole('link', { name: 'Set up your timetable' })
  await setUp.click()
  await expect(noSemester).toBeVisible()
  api.timetableLoaded = true
  await page.getByRole('button', { name: 'Back' }).click()

  await setUp.click()
  await page.getByRole('button', { name: /^Computers and Information Technology/ }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /15 December/ })).toBeVisible()
  await expect(page.getByText('B515').first()).toBeVisible()
  await expect(noSemester).toBeHidden()
  expect(api.writes).toEqual(['PUT /me/settings'])
})

test('whoever signed in with the wrong account can leave the setup', async ({ page, api }) => {
  api.hasGroup = false
  // Made with UPT alone: the account has no email of its own.
  const upt = api.me.identities.filter(({ provider }) => provider === 'upt-microsoft')
  api.me = { ...api.me, email: null, identities: upt }
  await openSignedIn(page, '/setup')
  await expect(page.getByText(`You're signed in as ${upt[0].email}.`)).toBeVisible()
  await page.getByRole('button', { name: 'Not you? Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
})
