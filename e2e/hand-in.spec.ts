import { expect, openSignedIn, test } from './app.ts'
import { NOW } from './data.ts'

test('hands in text only once it is confirmed', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  await page.getByLabel('Your text').fill('Replication keeps copies in step.')
  const handIn = page.getByRole('button', { name: 'Hand in', exact: true })

  await handIn.click()
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(api.writes).toEqual([])

  await handIn.click()
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/^Handed in, /)).toBeVisible()
  expect(api.handedIn).toBe('Replication keeps copies in step.')
  expect(api.writes).toEqual(['PUT /me/campus-virtual/courses/3/assignments/41/submission'])
})

test('tries again with what is there now, once it is confirmed', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  const text = page.getByLabel('Your text')
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await text.fill('The first version.')
  await page.getByRole('button', { name: 'Hand in', exact: true }).click()
  api.refusal = 'Something is wrong with it.'
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText('Something is wrong with it.')).toBeVisible()
  await expect(dialog).toBeHidden()

  await text.fill('The corrected version.')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(dialog).toBeVisible()
  expect(api.writes).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/^Handed in, /)).toBeVisible()
  expect(api.handedIn).toBe('The corrected version.')
})

test('a page left open sees what was handed in from another device', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  const text = page.getByLabel('Your text')
  const handIn = page.getByRole('button', { name: 'Hand in', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await text.fill('From the laptop.')
  api.handedIn = 'From the phone.'

  // It asks which one instead of replacing it.
  await handIn.click()
  const choice = page.getByRole('region', { name: 'Campus Virtual has another text' })
  await expect(choice).toContainText('From the phone.')
  await expect(dialog).toBeHidden()
  await expect(handIn).toBeDisabled()

  // Going on with that one keeps the student's own within reach.
  await choice.getByRole('button', { name: 'Use that one' }).click()
  await expect(text).toHaveValue('From the phone.')
  await page.getByRole('button', { name: 'Put mine back' }).click()
  await expect(text).toHaveValue('From the laptop.')
  await expect(choice).toBeHidden()
  await handIn.click()
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/^Handed in, /)).toBeVisible()
  expect(api.handedIn).toBe('From the laptop.')
  // It named the version it replaced.
  expect(api.versions).toEqual([NOW.toISOString()])
})

test('nothing is sent over what came in the meantime', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  const text = page.getByLabel('Your text')
  await text.fill('From the laptop.')
  await page.getByRole('button', { name: 'Hand in', exact: true }).click()
  api.overtakenBy = 'From the phone.'
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/changed in the meantime, so nothing was sent/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Campus Virtual has another text' })).toBeVisible()
  await expect(text).toHaveValue('From the laptop.')
  expect(api.handedIn).toBe('From the phone.')
})

test('a hand-in whose answer never came is looked for', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  const text = page.getByLabel('Your text')
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await text.fill('First try.')
  api.answerLost = 'notSaved'
  await page.getByRole('button', { name: 'Hand in', exact: true }).click()
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/doesn't have it so far/)).toBeVisible()
  await expect(text).toHaveValue('First try.')

  api.answerLost = 'saved'
  await page.getByRole('button', { name: 'Try again' }).click()
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/^Handed in, /)).toBeVisible()
  expect(api.writes).toHaveLength(2)
})

test('a hand-in that was made but can’t be read again is done, and only read', async ({
  page,
  api,
}) => {
  await openSignedIn(page, '/courses/3?open=cm:84')
  await page.getByLabel('Your text').fill('The only try.')
  await page.getByRole('button', { name: 'Hand in', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await expect(dialog).toBeVisible()
  api.unreadable = true
  await dialog.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText(/^Campus Virtual has it, but couldn't be read again/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)

  api.unreadable = false
  await page.getByRole('button', { name: 'Load again' }).click()
  await expect(page.getByText(/^Handed in, /)).toBeVisible()
  expect(api.handedIn).toBe('The only try.')
  expect(api.writes).toHaveLength(1)
})

test('a group assignment shows what the group handed in, to read', async ({ page, api }) => {
  api.groupText = 'Our design, by the three of us.'
  await openSignedIn(page, '/courses/3?open=cm:84')
  const card = page.getByRole('region', { name: "Your group's submission: Team 3" })
  await expect(card.getByText('Our design, by the three of us.')).toBeVisible()
  await expect(card.getByText("You've submitted it.")).toBeVisible()
  await expect(
    card.getByText('It waits for 2 more members of the group to submit it.'),
  ).toBeVisible()
  await expect(card.getByRole('link', { name: /Open on Campus Virtual/ })).toBeVisible()
  await expect(card.getByRole('textbox')).toHaveCount(0)
  // Teammates read the comments too.
  const comments = page.getByRole('region', { name: "Comments on your group's submission" })
  await expect(comments.getByText('Your group and the teaching staff see these.')).toBeVisible()
})

for (const [waitingFor, says] of [
  [3, 'It waits for you and 2 more members of the group to submit it.'],
  [1, 'It only waits for you to submit it.'],
] as const)
  test(`a group assignment you haven't submitted waits for you: ${waitingFor}`, async ({
    page,
    api,
  }) => {
    api.groupText = 'Our design, by the three of us.'
    api.groupWaits = { waitingFor, submittedByYou: false }
    await openSignedIn(page, '/courses/3?open=cm:84')
    await expect(page.getByText(says)).toBeVisible()
    await expect(page.getByText("You've submitted it.")).toBeHidden()
  })

test('says before saving that the text loses its formatting', async ({ page, api }) => {
  api.handedIn = 'Two **points**.'
  api.formatted = true
  await openSignedIn(page, '/courses/3?open=cm:84')
  const says = 'Your text is saved without the formatting it has on Campus Virtual'
  const text = page.getByLabel('Your text')
  await expect(text).toBeVisible()
  await expect(page.getByText(says)).toBeHidden()
  await text.fill('Three points.')
  await expect(page.getByText(says)).toBeVisible()
  await page.getByRole('button', { name: 'Hand in', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
  await expect(dialog.getByText(says)).toBeVisible()
  expect(api.writes).toEqual([])
})
