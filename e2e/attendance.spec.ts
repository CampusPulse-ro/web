import { expect, openSignedIn, test } from './app.ts'
import { ATTENDANCE } from './data.ts'

const MARK = `POST /me/campus-virtual/attendance/${ATTENDANCE}/sessions/7`

for (const recorded of [true, false])
  test(`a mark without an answer that was${recorded ? '' : ' not'} recorded is looked up, not repeated`, async ({
    page,
    api,
  }) => {
    await openSignedIn(page, `/courses/3?open=cm:${ATTENDANCE}`)
    await page.getByRole('button', { name: 'Show sessions' }).click()
    const ask = page.getByRole('dialog', { name: 'Show the sessions?' })
    await ask.getByRole('button', { name: 'Show sessions' }).click()
    await page.getByText('Present', { exact: true }).click()
    const mark = page.getByRole('button', { name: 'Mark attendance' })
    await mark.click()
    api.answerLost = recorded ? 'saved' : 'notSaved'
    const confirm = page.getByRole('dialog', { name: 'Mark yourself “Present”?' })
    await confirm.getByRole('button', { name: 'Mark attendance' }).click()

    // It can't be told: no second mark is offered before the sessions were looked at.
    await expect(page.getByText("so we can't tell whether it was recorded")).toBeVisible()
    await expect(mark).toBeHidden()
    await page.getByRole('button', { name: 'Look again' }).click()
    await expect(page.getByText("so we can't tell whether it was recorded")).toBeHidden()
    if (recorded) await expect(mark).toBeHidden()
    else await expect(mark).toBeVisible()
    expect(api.present).toBe(recorded)
    expect(api.writes.filter((write) => write === MARK)).toHaveLength(1)
  })
