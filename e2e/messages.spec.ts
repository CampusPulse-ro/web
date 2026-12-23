import { expect, openSignedIn, test } from './app.ts'
import { teacher } from './data.ts'

const name = teacher.person.fullName

test('a message that did not go is kept, says so and can be sent again', async ({ page, api }) => {
  await openSignedIn(page, `/deadlines?open=dm:${teacher.person.id}`)
  const write = page.getByLabel(`Write to ${name}…`)
  api.refusesMessage = true
  await write.fill('Is the lab open on Friday?')
  await page.getByRole('button', { name: `Send to ${name}` }).click()
  const log = page.getByRole('log')
  await expect(log.getByText("Campus Virtual didn't take the message.")).toBeVisible()

  // Another page, and the browser opened again: it is still there.
  await page.goto(`/deadlines?open=dm:${teacher.person.id}`)
  await expect(log.getByText('Is the lab open on Friday?')).toBeVisible()
  expect(api.chat).toEqual([])
  await log.getByRole('button', { name: 'Try again' }).click()
  await expect(log.getByText("Campus Virtual didn't take the message.")).toBeHidden()
  await expect(log.getByText('Is the lab open on Friday?')).toHaveCount(1)
  await expect.poll(() => api.chat).toEqual(['Is the lab open on Friday?'])
})
