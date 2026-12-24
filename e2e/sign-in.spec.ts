import type { Page } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'

async function signIn(page: Page) {
  await page.getByRole('button', { name: 'Continue with email' }).click()
  await page.getByLabel('Email', { exact: true }).fill('ana.test@example.com')
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')
}

test('signs in with a code from an email', async ({ page, api }) => {
  await page.goto('/week')
  await signIn(page)
  // On to the page asked for.
  await expect(page.getByRole('heading', { level: 1, name: 'Week 12' })).toBeVisible()
  await expect(page).toHaveURL(/\/week/)
  expect(api.writes).toEqual([])
})

const ASSIGNMENT = '/courses/3?open=cm:84'

/** The hand-in texts this browser keeps (`stagedStore.ts`). */
const kept = (page: Page) =>
  page.evaluate(`new Promise((resolve) => {
    const opening = indexedDB.open('campuspulse-staging')
    opening.onsuccess = () => {
      const all = opening.result.transaction('stages').objectStore('stages').getAll()
      all.onsuccess = () => {
        opening.result.close()
        resolve(all.result.map((stage) => stage.text))
      }
    }
  })`)

/** Writes a hand-in and doesn't send it. */
async function writeText(page: Page) {
  await openSignedIn(page, ASSIGNMENT)
  await page.getByLabel('Your text').fill('Not sent yet.')
  await expect.poll(() => kept(page)).toEqual(['Not sent yet.'])
}

test('signing out names what isn’t sent, then leaves nothing of it in the browser', async ({
  page,
}) => {
  await writeText(page)
  await page.goto('/profile')
  const signOut = page.getByRole('button', { name: 'Sign out', exact: true })
  await signOut.click()
  const dialog = page.getByRole('dialog', { name: 'Sign out and lose this?' })
  await expect(dialog.getByText('Your work for “Lab 4 report”, not handed in yet')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Stay' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  expect(await kept(page)).toEqual(['Not sent yet.'])

  await signOut.click()
  await dialog.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByRole('button', { name: 'Continue with email' })).toBeVisible()
  await expect
    .poll(() => page.evaluate('Object.keys(localStorage).filter((key) => key.includes("pulse"))'))
    .toEqual([])
  expect(await kept(page)).toEqual([])

  await signIn(page)
  await expect(page).toHaveURL(/\/today/)
  await page.goto(ASSIGNMENT)
  await expect(page.getByLabel('Your text')).toHaveValue('')
})

test('a session that the student ended on another device leaves nothing here', async ({
  page,
  api,
}) => {
  await writeText(page)
  api.sessionEnded = 'session-ended'
  await page.reload()
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(page.getByRole('button', { name: 'Continue with email' })).toBeVisible()
  await expect(page.getByText(/^Your session has expired/)).toHaveCount(0)
  expect(await kept(page)).toEqual([])
})

test('a session that ends by itself keeps what was not sent', async ({ page, api }) => {
  await writeText(page)
  api.sessionEnded = 'refresh-invalid'
  await page.reload()
  await expect(page.getByText(/^Your session has expired/)).toBeVisible()

  api.sessionEnded = false
  await signIn(page)
  await expect(page.getByLabel('Your text')).toHaveValue('Not sent yet.')
})
