import type { Locator, Page } from '@playwright/test'
import { expect, openSignedIn, test } from './app.ts'
import { NOW, teacher } from './data.ts'

/** Presses a button with the keyboard: what comes up has to take the focus itself. */
async function press(button: Locator) {
  await button.focus()
  await button.page().keyboard.press('Enter')
}
/** The last step of starting and submitting takes no press in its first half second. */
const readStep = (page: Page) => page.waitForTimeout(600)
async function start(page: Page) {
  await openSignedIn(page, '/courses/3?open=cm:90')
  await press(page.getByRole('button', { name: 'Start attempt' }))
  const dialog = page.getByRole('dialog', { name: /^Start/ })
  await press(dialog.getByRole('button', { name: 'Continue' }))
  await readStep(page)
  await press(dialog.getByRole('button', { name: 'Start', exact: true }))
}

test('a quiz by keyboard: the focus goes along, and each question comes with its words', async ({
  page,
  api,
}) => {
  await start(page)
  await expect(page.getByText('Page 1 of 2')).toBeFocused()
  const first = page.getByRole('group', { name: 'Question 1 Name an amphibian:' })
  const answer = first.getByRole('textbox', { name: 'Answer' })
  await expect(answer).toHaveAccessibleDescription('Name an amphibian:')
  await answer.fill('frog')
  await press(page.getByRole('button', { name: 'Next', exact: true }))
  await expect(page.getByText('Page 2 of 2')).toBeFocused()

  // On a wide window it stands under the question map too.
  await press(page.getByRole('button', { name: /^Finish attempt/ }).last())
  await expect(page.getByRole('heading', { name: 'Summary of your attempt' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Question 1, Answered' })).toBeVisible()
  await press(page.getByRole('button', { name: 'Question 2, Not answered' }))
  await expect(page.getByText('Page 2 of 2')).toBeFocused()

  await press(page.getByRole('button', { name: /^Finish attempt/ }).last())
  await press(page.getByRole('button', { name: 'Submit all and finish' }))
  const dialog = page.getByRole('dialog')
  await press(dialog.getByRole('button', { name: 'Continue' }))
  await readStep(page)
  await press(dialog.getByRole('button', { name: 'Submit', exact: true }))
  await expect(page.getByRole('region', { name: '5 / 10' })).toBeFocused()
  expect(api.quiz.texts[0]).toBe('frog')
})

test('when a quiz’s time runs out, the focus is on what became of it', async ({ page, api }) => {
  api.quiz.seconds = 6
  await start(page)
  await page.getByRole('textbox', { name: 'Answer' }).fill('newt')
  const result = page.getByRole('region', { name: /^Time's up\. Your answers were submitted\./ })
  await expect(result).toBeFocused({ timeout: 12_000 })
  expect(api.quiz.texts[0]).toBe('newt')
})

test('in a quiz with a grace period, only the student submits', async ({ page, api }) => {
  api.quiz.seconds = 6
  api.quiz.graceSeconds = 600
  await start(page)
  await page.getByRole('textbox', { name: 'Answer' }).fill('toad')
  await expect(page.getByText("Time's up. You have 10 minutes to submit.")).toBeVisible({
    timeout: 12_000,
  })
  await expect(page.getByText('Submitting your answers…')).toHaveCount(0)
  await expect.poll(() => [api.quiz.state, api.quiz.texts[0]]).toEqual(['overdue', 'toad'])
  await press(page.getByRole('button', { name: /^Finish attempt/ }).last())
  await press(page.getByRole('button', { name: 'Submit all and finish' }))
  const dialog = page.getByRole('dialog')
  await press(dialog.getByRole('button', { name: 'Continue' }))
  await readStep(page)
  await press(dialog.getByRole('button', { name: 'Submit', exact: true }))
  await expect(page.getByRole('region', { name: '5 / 10' })).toBeFocused()
})

test('an attempt that didn’t count is told on any page', async ({ page, api }) => {
  // The page was closed with the attempt running; nobody handed it in, and Campus Virtual closed it.
  api.quiz.state = 'abandoned'
  const running = {
    cmid: 90,
    attemptId: 7,
    name: 'Lab quiz',
    endsAt: NOW.getTime() - 600_000,
    offset: 0,
    timed: true,
    grace: false,
  }
  await page.addInitScript(
    (kept) => {
      if ((globalThis as { origin?: string }).origin !== 'null')
        localStorage.setItem('campuspulse.quiz.running', kept)
    },
    JSON.stringify([running]),
  )
  await openSignedIn(page, '/week')
  const told = page.getByRole('dialog', { name: "Your attempt wasn't submitted in time" })
  await expect(told).toContainText('“Lab quiz” ended while you were away from it')
  const open = told.getByRole('button', { name: 'Open the quiz' })
  await expect(open).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(told).toBeHidden()
  await expect(page.getByText('Never submitted')).toBeVisible()
})

test('with an API that can’t see to its end, an attempt is taken on Campus Virtual', async ({
  page,
  api,
}) => {
  api.quiz.seesToTheEnd = false
  await openSignedIn(page, '/courses/3?open=cm:90')
  await expect(page.getByRole('link', { name: /Campus Virtual/ }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start attempt' })).toHaveCount(0)
})

test('while an attempt runs, the way back to it lies over nothing on a phone’s screen', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'Wider windows have it in the rail.')
  await start(page)
  await expect(page.getByRole('textbox', { name: 'Answer' })).toBeVisible()
  await page.goto(`/messages?open=dm:${teacher.person.id}`)
  const back = page.getByRole('button', { name: /^Back to the quiz attempt/ })
  await expect(back).toBeVisible()
  // The field at the screen's foot keeps all of its room.
  const write = page.getByLabel(`Write to ${teacher.person.fullName}…`)
  await expect(write).toBeVisible()
  const [field, way] = await Promise.all([write.boundingBox(), back.boundingBox()])
  expect(field!.y + field!.height).toBeLessThanOrEqual(way!.y)
  await back.click()
  await expect(page.getByRole('heading', { level: 2, name: 'Lab quiz' })).toBeVisible()
})
