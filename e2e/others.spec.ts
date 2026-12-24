import type { Page } from '@playwright/test'
import { expect, FILE_LINK, openSignedIn, test } from './app.ts'
import { linkedFile } from './data.ts'
import * as made from './files.ts'

/** Whatever is asked of another site: answered with an empty page, and listed. */
let elsewhere: string[] = []
test.beforeEach(async ({ context }) => {
  elsewhere = []
  await context.route(`${made.ELSEWHERE}/**`, (route) => {
    elsewhere.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: 'Elsewhere' })
  })
})

// The document's picture from elsewhere is stopped by its frame's own policy.
test.afterEach(({ api }) => {
  api.stopped = api.stopped.filter((message) => !message.includes('/courses/null'))
})

/** Opens a course's file, as Campus Virtual would give it. The converter is off. */
async function openFile(page: Page, name: string, type: string, body: string | Uint8Array) {
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-expose-headers': 'ETag, Content-Disposition, Content-Range',
  }
  await page.route(FILE_LINK, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers })
      : route.fulfill({
          headers: {
            ...headers,
            ETag: '"one"',
            'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
          },
          contentType: type,
          body: Buffer.from(body),
        }),
  )
  await page.route('**/files/*/preview', (route) =>
    route.fulfill({
      status: 503,
      headers,
      json: { type: 'conversion-unavailable', status: 503 },
    }),
  )
  await openSignedIn(page, `/courses/3?open=file:${linkedFile}`)
}

/** Nothing of a file's ran, on the page or in a frame in it, and nothing was asked of another site. */
async function onlyShown(page: Page) {
  for (const frame of page.frames())
    expect(await frame.evaluate('document.documentElement.dataset.ran ?? null')).toBeNull()
  expect(elsewhere).toEqual([])
  expect(new URL(page.url()).pathname).toBe('/courses/3')
}

/** Follows a link, to a tab that knows nothing of this one. */
async function opensOutside(page: Page, follow: () => Promise<void>) {
  const [tab] = await Promise.all([page.context().waitForEvent('page'), follow()])
  await expect(tab).toHaveURL(`${made.ELSEWHERE}/site`)
  expect(await tab.evaluate('window.opener === null')).toBe(true)
  await tab.close()
  elsewhere = []
}

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

test('a Word document is drawn in a frame that knows nothing of the app', async ({ page }) => {
  await openFile(page, 'report.docx', WORD, made.busyDocument())
  const frame = page.locator('iframe[title="report.docx"]')
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
  const shown = frame.contentFrame()
  await expect(shown.getByText('The first page')).toBeVisible()
  expect(await shown.locator('body').evaluate('window.origin')).toBe('null')
  await shown.getByText('A link that runs').click()
  await shown.getByText('A link that holds a page').click()
  await onlyShown(page)
  expect(page.context().pages()).toHaveLength(1)
  await opensOutside(page, () => shown.getByText('A link to a site').click())
  await onlyShown(page)
})

test('its zoom and the panels’ keys work from inside the document', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keys')
  await openFile(page, 'report.docx', WORD, made.busyDocument())
  const frame = page.locator('iframe[title="report.docx"]')
  const line = frame.contentFrame().getByText('Line 1', { exact: true })
  const height = async () => (await line.boundingBox())!.height
  await expect(line).toBeVisible()
  const fitted = await height()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(height).toBeGreaterThan(fitted)
  await frame.click({ position: { x: 200, y: 200 } })
  await page.keyboard.press('Control+0')
  await expect.poll(height).toBe(fitted)
  await page.keyboard.press('Control+-')
  await expect.poll(height).toBeLessThan(fitted)
  await expect(frame).toBeFocused()
  await page.keyboard.press('F6')
  await expect(frame).not.toBeFocused()
})

test('what its frame says does no more than a student could in it', async ({ page }) => {
  // Nothing was pressed.
  await page.addInitScript(
    `Object.defineProperty(Navigator.prototype, 'userActivation', { value: { isActive: false } })`,
  )
  await openFile(page, 'report.docx', WORD, made.busyDocument())
  const shown = page.locator('iframe[title="report.docx"]').contentFrame()
  await expect(shown.getByText('The first page')).toBeVisible()
  await page.evaluate('addEventListener("keydown", (event) => (window.heard = event.key))')
  await shown.locator('body').evaluate(`
    parent.postMessage({ type: 'open', address: '${made.ELSEWHERE}/site' }, '*')
    parent.postMessage({ type: 'key', key: 'Enter', ctrlKey: false, shiftKey: false }, '*')
    parent.postMessage({ type: 'key', key: 'Escape', ctrlKey: false, shiftKey: false }, '*')`)
  await page.waitForTimeout(500)
  expect(await page.evaluate('window.heard ?? null')).toBeNull()
  expect(page.context().pages()).toHaveLength(1)
  await expect(shown.getByText('The first page')).toBeVisible()
  await onlyShown(page)
})

test('a Word document that is never drawn ends in its download', async ({ page }) => {
  // The app never hears that it is.
  await page.addInitScript(
    `addEventListener('message', (event) => event.data?.type === 'drawn' && event.stopImmediatePropagation())`,
  )
  await openFile(page, 'report.docx', WORD, made.busyDocument())
  await expect(page.locator('iframe[title="report.docx"]')).toBeAttached()
  await page.clock.fastForward(16_000)
  const card = page.locator('[data-file-canvas]')
  await expect(card.getByRole('button', { name: 'Download' })).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
})

test('and so does one that a browser couldn’t lay out', async ({ page }) => {
  await openFile(page, 'report.docx', WORD, made.deepDocument())
  const card = page.locator('[data-file-canvas]')
  await expect(card.getByRole('button', { name: 'Download' })).toBeVisible()
})

test('a Markdown file looks like itself and leaves the app alone', async ({ page }) => {
  await openFile(page, 'notes.md', 'text/markdown', made.markdown)
  await expect(page.getByRole('heading', { name: 'The first heading' })).toBeVisible()
  const text = page.locator('[data-file-canvas] .cp-html')
  await expect(text.locator('script, style, iframe, form, input, [name], [id]')).toHaveCount(0)
  await text.getByText('A link that runs').click()
  await onlyShown(page)
  await opensOutside(page, () => text.getByText('A link to a site').click())
})

test('an HTML file stays in its frame, and its links open in a new tab', async ({ page, api }) => {
  await openFile(page, 'page.html', 'text/html', made.webPage)
  const frame = page.locator('iframe[title="page.html"]')
  await expect(frame).toHaveAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox')
  const shown = frame.contentFrame()
  await expect(shown.getByRole('heading', { name: 'The first heading' })).toBeVisible()
  await shown.getByRole('button', { name: 'Send' }).click()
  await shown.getByText('A link that runs').click()
  await onlyShown(page)
  // A tab that this one may have opened is empty.
  for (const tab of page.context().pages().slice(1)) {
    expect(tab.url()).toBe('about:blank')
    expect(await tab.evaluate('document.documentElement.dataset.ran ?? null')).toBeNull()
    await tab.close()
  }
  await opensOutside(page, () => shown.getByText('Its link to a site').click())
  api.stopped = []
})

for (const [name, type] of [
  ['plan.svg', 'image/svg+xml'],
  ['plan.svg', 'text/html'],
  ['photo.png', 'text/html'],
  ['photo.png', 'image/svg+xml'],
])
  test(`${name} that comes as ${type} is a picture, also in a tab of its own`, async ({ page }) => {
    const svg = name.endsWith('.svg')
    await openFile(page, name, type, svg ? made.drawing : made.MARKUP)
    const picture = page.locator('[data-file-canvas] img')
    await expect(picture).toHaveAttribute('src', svg ? /^data:image\/svg\+xml;/ : /^blob:/)
    await expect(picture).toHaveJSProperty('naturalWidth', svg ? 120 : 0)
    await onlyShown(page)
    // As the browser's own "Open image in new tab" does: a drawing may run there, with no site's
    // origin; anything else isn't a page.
    const tab = await page.context().newPage()
    await tab.goto((await picture.getAttribute('src'))!).catch(() => undefined)
    if (svg) expect(await tab.evaluate('window.origin')).toBe('null')
    expect(await tab.evaluate('document.querySelector("script") !== null')).toBe(svg)
  })

test('a table is text, whatever is in its cells', async ({ page }) => {
  await openFile(
    page,
    'marks.csv',
    'text/csv',
    `The first cell;"${made.MARKUP.replaceAll('"', '""')}"\n`,
  )
  await expect(page.getByRole('cell', { name: 'The first cell' })).toBeVisible()
  await expect(page.getByRole('table')).toContainText('</pre></style>')
  await onlyShown(page)
})

test('and so is a workbook', async ({ page }) => {
  await openFile(page, 'marks.xlsx', 'application/octet-stream', made.workbook())
  await expect(page.getByRole('cell', { name: 'The first cell' })).toBeVisible()
  await expect(page.getByRole('table')).toContainText('</pre></style>')
  await onlyShown(page)
})

test('code is text, coloured', async ({ page }) => {
  await openFile(page, 'main.js', 'text/html', `const first = 1 // ${made.MARKUP}\n`)
  await expect(page.locator('.cp-code')).toContainText('const first = 1 // </pre></style>')
  await expect(page.locator('.cp-code :is(img, script, svg)')).toHaveCount(0)
  await onlyShown(page)
})

test('an archive’s names are text, and what is in it is shown the same way', async ({ page }) => {
  await openFile(page, 'lab.zip', 'application/zip', made.archive())
  const canvas = page.locator('[data-file-canvas]')
  await expect(canvas.getByText('notes.txt')).toBeVisible()
  await expect(canvas.getByText('onerror=')).toBeVisible()
  await canvas.getByText('plan.svg').click()
  await expect(canvas.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml;/)
  await onlyShown(page)
})

test('a PDF’s links lead to sites only', async ({ page }) => {
  await openFile(page, 'slides.pdf', 'application/pdf', made.pdf())
  await expect(page.getByText('The first page')).toBeVisible()
  const links = page.locator('.annotationLayer a[href]')
  await expect(links).toHaveCount(1)
  await expect(links).toHaveAttribute('href', `${made.ELSEWHERE}/site`)
  await onlyShown(page)
  await opensOutside(page, () => links.click())
})

test('a file’s name is text', async ({ page }) => {
  const name = `${made.MARKUP}.txt`
  await openFile(page, name, 'text/plain', 'The first line')
  await expect(page.getByText('The first line')).toBeVisible()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await onlyShown(page)
})

test('a teacher’s text and link lead where they say, in a new tab', async ({ page, api }) => {
  api.activity = {
    modName: 'url',
    descriptionHtml: `<p>${made.MARKUP}<img name="createElement" src="data:,"><img id="main" src="data:,"><b>Read this</b></p><img src="data:," usemap="#all" width="300" height="100"><map name="all"><area shape="default" href="${made.ELSEWHERE}/hidden"></map><p><a href="javascript:void(document.documentElement.dataset.ran='yes')">A link that runs</a> <a href="${made.ELSEWHERE}/site">A link to a site</a></p>`,
    link: {
      url: "javascript:void(document.documentElement.dataset.ran='yes')",
      domain: 'elsewhere.example',
      service: 'youtube',
      embedUrl: `${made.ELSEWHERE}/embed/x`,
    },
  }
  await openSignedIn(page, '/courses/3?open=cm:301')
  await expect(page.getByText('Read this')).toBeVisible()
  await page.getByText('A link that runs').click()
  await expect(page.locator('area, [usemap], iframe, a[href^="javascript:"]')).toHaveCount(0)
  await onlyShown(page)
  await opensOutside(page, () => page.getByText('A link to a site').click())
})
