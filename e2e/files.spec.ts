import { expect, FILE_LINK, openSignedIn, test } from './app.ts'
import { linkedFile, NOW } from './data.ts'

test('a file without a date is asked about again after ten minutes', async ({ page, api }) => {
  // The teacher's file, as Campus Virtual has it now.
  let version = { tag: '"one"', text: 'Hand in by Friday.' }
  const asked: string[] = []
  await page.route(FILE_LINK, (route) => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-expose-headers': 'ETag',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const same = route.request().headers()['if-none-match'] === version.tag
    asked.push(same ? 'unchanged' : version.text)
    return route.fulfill(
      same
        ? { status: 304, headers }
        : {
            headers: { ...headers, ETag: version.tag },
            contentType: 'text/plain',
            body: version.text,
          },
    )
  })
  await openSignedIn(page, '/courses/3?open=cm:301')
  await page.getByRole('link', { name: 'rules.txt' }).click()
  await expect(page.getByText('Hand in by Friday.')).toBeVisible()
  /** The same file, on the page opened anew this long after. */
  const again = async (minutes: number) => {
    await page.clock.setFixedTime(new Date(NOW.getTime() + minutes * 60_000))
    await page.goto(`/courses/3?open=file:${linkedFile}`)
  }
  await again(5)
  await expect(page.getByText('Hand in by Friday.')).toBeVisible()
  expect(asked).toEqual(['Hand in by Friday.'])

  await again(12)
  await expect(page.getByText('Hand in by Friday.')).toBeVisible()
  expect(asked).toEqual(['Hand in by Friday.', 'unchanged'])

  version = { tag: '"two"', text: 'Hand in by Monday.' }
  await again(24)
  await expect(page.getByText('Hand in by Monday.')).toBeVisible()
  expect(asked).toEqual(['Hand in by Friday.', 'unchanged', 'Hand in by Monday.'])
  expect(api.writes).toEqual([])
})

test('a file opened from a copied link has its name, and is read once', async ({ page }) => {
  const asked: (string | undefined)[] = []
  await page.route(FILE_LINK, (route) => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-expose-headers': 'Content-Disposition, ETag',
      'content-disposition': 'inline; filename="rules.txt"',
      ETag: '"one"',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    asked.push(route.request().headers().range)
    return route.fulfill({ headers, contentType: 'text/plain', body: 'Hand in by Friday.' })
  })
  await openSignedIn(page, `/courses/3?open=file:${linkedFile}`)
  await expect(page.getByText('Hand in by Friday.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'rules.txt' })).toBeVisible()
  // Its name, then the whole of it.
  expect(asked).toEqual(['bytes=0-0', undefined])
})
