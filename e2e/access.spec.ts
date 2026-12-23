import { expect, openSignedIn, test } from './app.ts'
import { NOW } from './data.ts'

test('when access has ended, it says so where the data is, and shows what was saved', async ({
  page,
  api,
  isMobile,
}) => {
  // A phone's browser can't take Campus Virtual's answer (`canConnectHere`).
  if (isMobile) await page.addInitScript('delete Navigator.prototype.registerProtocolHandler')
  await openSignedIn(page, '/courses')
  const course = page.locator('#main [data-origin-key="course:3"]')
  await expect(course).toBeVisible()

  api.accessEnded = true
  await page.clock.setFixedTime(new Date(NOW.getTime() + 5 * 60_000))
  await page.goto('/courses')
  await expect(page.getByText(/access ended on .+\. This is what was saved at/)).toBeVisible()
  await expect(course).toBeVisible()
  // Never opened before: there is nothing saved to show.
  await page.goto('/courses/3')
  await expect(page.getByText(/access ended on .+\. Connect again to see this\./)).toBeVisible()

  // An activity opened by its address says the same, not that it is gone.
  await page.goto('/courses/3?open=cm:301')
  const activity = page.locator('[data-panel], [data-activity-frame]')
  await expect(activity.getByText(/access ended on .+\. Connect again to see this\./)).toBeVisible()

  // The notification leads to connecting, or to Profile in a browser that can't connect.
  await page.goto('/today')
  await page.evaluate(`(() => {
    const t0 = performance.now(); window.saw = []
    const say = (x) => window.saw.push(Math.round(performance.now() - t0) + ' ' + x)
    const name = (e) => e && e.nodeType === 1 ? e.tagName + '.' + String(e.className).slice(0, 40) + ' "' + (e.textContent || '').slice(0, 30) + '"' : String(e && e.nodeName)
    const row = () => [...document.querySelectorAll('button, a')].find((b) => /Campus Virtual access ended/.test(b.textContent))
    let last = null, top = null
    const frame = () => { const r = row(); if (r !== last) { say((r ? 'row there ' : 'row gone ') + (last ? 'old connected ' + last.isConnected : '')); last = r } if (r) { const b = r.getBoundingClientRect(); const now = Math.round(b.x) + ',' + Math.round(b.y); if (now !== top) { say('row at ' + now); top = now } } requestAnimationFrame(frame) }
    frame()
    for (const type of ['pointerdown', 'pointerup', 'click']) addEventListener(type, (e) => say(type + ' on ' + name(e.target) + ' at ' + Math.round(e.clientX) + ',' + Math.round(e.clientY)), true)
  })()`)
  await page.getByRole('button', { name: /^Notifications/ }).click()
  const said: string[] = []
  page.on('request', (r) => said.push(`${r.method()} ${new URL(r.url()).pathname}`))
  page.on('framenavigated', (f) => said.push(`navigated ${f.url()}`))
  page.on('pageerror', (e) => said.push(`error ${e.message}`))
  await page.getByText('Campus Virtual access ended').click()
  await page.waitForTimeout(1500)
  const dialogs = await page.locator('dialog').count()
  if (!dialogs)
    console.log(
      `TRACE ${((await page.evaluate('window.saw')) as string[]).join(' | ')} ## ${said.join(' | ')}`,
    )
  await expect(
    isMobile
      ? page.getByRole('heading', { level: 1, name: 'Profile' })
      : page.getByRole('dialog', { name: 'Connect Campus Virtual' }),
  ).toBeVisible()
})

test('Profile says until when Campus Virtual is connected', async ({ page }) => {
  await openSignedIn(page, '/profile')
  await expect(page.getByText(/^Until .+ at the latest$/)).toBeVisible()
})
