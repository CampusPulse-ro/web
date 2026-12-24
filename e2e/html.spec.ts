import type { Page } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'
import { linkedFile } from './data.ts'

/** Each piece of a teacher's HTML on the page is in a box that holds what it paints (which an inline
 * one doesn't). Answers how many there are. */
async function held(page: Page) {
  const boxes = await page.locator('.cp-html').all()
  for (const box of boxes) {
    await expect(box).toHaveCSS('contain', 'paint')
    await expect(box).not.toHaveCSS('display', 'inline')
  }
  return boxes.length
}

test('teachers’ HTML stays in its box, with room for the focus ring on a link', async ({
  page,
}) => {
  await openSignedIn(page, '/courses/3?open=cm:301')
  const link = page.getByRole('link', { name: 'rules.txt' })
  await expect(link).toBeVisible()
  expect(await held(page)).toBeGreaterThan(0)
  const [ring, box] = await Promise.all([
    link.boundingBox(),
    page.locator('.cp-html').filter({ has: link }).boundingBox(),
  ])
  // The ring stands 2 px off, 2 px wide.
  expect(ring!.x - 4).toBeGreaterThanOrEqual(box!.x)
})

test('so do the short pieces that stand in a line', async ({ page }) => {
  await openSignedIn(page, '/courses/3?open=cm:203')
  await page.getByRole('button', { name: 'Answer', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Yes' })).toBeVisible()
  // The question, and its two options.
  expect(await held(page)).toBe(3)
})

test('and their pictures show, and their files open here', async ({ page, api }) => {
  api.surveyAsks = `Is <img src="/me/campus-virtual/files/${linkedFile}" alt="this board"> in <a href="/me/campus-virtual/files/${linkedFile}">rules.txt</a>?`
  await page.route('**/linked-*', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      contentType: 'text/plain',
      body: 'Hand in by Friday.',
    }),
  )
  await openSignedIn(page, '/courses/3?open=cm:203')
  await page.getByRole('button', { name: 'Answer', exact: true }).click()
  await expect(page.getByRole('img', { name: 'this board' })).toHaveAttribute(
    'src',
    /^https:.*\/linked-picture$/,
  )
  await page.getByRole('link', { name: 'rules.txt' }).click()
  await expect(page).toHaveURL(new RegExp(`open=.*file(:|%3A)${linkedFile}`))
})
