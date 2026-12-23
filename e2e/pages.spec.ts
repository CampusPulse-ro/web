import { AxeBuilder } from '@axe-core/playwright'
import { expect, openSignedIn, test } from './app.ts'

const pages: [address: string, shows: RegExp][] = [
  ['/today', /B515/],
  ['/week', /B418/],
  ['/deadlines', /Print the poster/],
  ['/courses', /Software testing and quality/],
  ['/courses/3?open=cm:84', /Your text/],
]

for (const [address, shows] of pages)
  test(`${address} shows its data and is accessible`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openSignedIn(page, address)
    await expect(page.getByText(shows).filter({ visible: true }).first()).toBeVisible()
    const violations = async () => {
      const found = await new AxeBuilder({ page })
        // The logo's "cp" and the initials in an avatar are pictures, not labels to say aloud.
        .disableRules('label-content-name-mismatch')
        .analyze()
      return found.violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`)
    }
    // Asked until the page has settled: a part still loading or fading in isn't how it stays.
    await expect.poll(violations, { timeout: 10_000 }).toEqual([])
  })
