import { expect, openSignedIn, test } from './app.ts'
import { ELSEWHERE, MARKUP } from './files.ts'

const RUN = "document.documentElement.dataset.ran='yes'"

test('markup that got onto the page by mistake starts nothing', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.evaluate(`(() => {
    const box = document.createElement('div')
    box.innerHTML = ${JSON.stringify(`${MARKUP}<iframe srcdoc="<script>parent.${RUN}</script>"></iframe><a href="javascript:${RUN}">A link that runs</a>`)}
    const script = document.createElement('script')
    script.textContent = ${JSON.stringify(RUN)}
    const elsewhere = document.createElement('script')
    elsewhere.src = '${ELSEWHERE}/script.js'
    document.body.append(box, script, elsewhere)
    box.querySelector('a').click()
  })()`)
  // The image, the drawing, the frame, the link, and the two scripts (WebKit tells of five).
  await expect.poll(() => api.stopped.length).toBeGreaterThanOrEqual(5)
  expect(await page.evaluate('document.documentElement.dataset.ran ?? null')).toBeNull()
  api.stopped = []
})

test('and a page made of our own bytes starts nothing either', async ({ page, api }) => {
  await openSignedIn(page, '/courses/3')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    page.evaluate(
      `(() => {
      const body = '<h1>A page</h1><script>${RUN}</script>'
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([body], { type: 'text/html' }))
      link.target = '_blank'
      link.click()
    })()`.replace("dataset.ran='yes'", 'dataset.ran="yes"'),
    ),
  ])
  await expect(tab.getByRole('heading', { name: 'A page' })).toBeVisible()
  expect(await tab.evaluate('document.documentElement.dataset.ran ?? null')).toBeNull()
  api.stopped = []
})

test('another site doesn’t learn where a visit comes from, but for a video’s player', async ({
  page,
  api,
}) => {
  const from: Record<string, string | undefined> = {}
  await page
    .context()
    .route(/^https:\/\/(elsewhere\.example|www\.youtube-nocookie\.com)\//, async (route) => {
      const request = route.request()
      from[new URL(request.url()).pathname] = (await request.allHeaders()).referer
      await route.fulfill({ contentType: 'text/html', body: '' })
    })
  api.activity = {
    modName: 'url',
    descriptionHtml: `<p>A plan <img src="${ELSEWHERE}/plan.png"></p>`,
    link: {
      url: 'https://www.youtube.com/watch?v=x',
      domain: 'youtube.com',
      service: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/x',
    },
  }
  await openSignedIn(page, '/courses/3?open=cm:301')
  await expect.poll(() => Object.keys(from).sort()).toEqual(['/embed/x', '/plan.png'])
  expect(from['/plan.png']).toBeUndefined()
  expect(from['/embed/x']).toBe(new URL('/', page.url()).href)
})
