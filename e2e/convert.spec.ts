import type { Page } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { expect, openSignedIn, test } from './app.ts'

/** The files waiting to be handed in, as this browser keeps them (`stagedStore.ts`). */
const staged = (page: Page) =>
  page.evaluate(`new Promise((resolve) => {
    const opening = indexedDB.open('campuspulse-staging')
    opening.onsuccess = () => {
      const all = opening.result.transaction('stages').objectStore('stages').getAll()
      all.onsuccess = async () => {
        opening.result.close()
        const files = all.result.flatMap((stage) => stage.files)
        resolve(await Promise.all(files.map(async ({ file, name, bytes }) => ({
          name: file?.name ?? name,
          bytes: [...new Uint8Array(file ? await file.arrayBuffer() : bytes)],
        }))))
      }
    }
  })`) as Promise<{ name: string; bytes: number[] }[]>

/** A JPEG twice as wide as high, that says it was taken with the phone turned (EXIF orientation 6). */
async function sidewaysPhoto(page: Page) {
  const wide = (await page.evaluate(`new Promise((resolve) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 200 })
    canvas.getContext('2d').fillRect(0, 0, 400, 200)
    canvas.toBlob(async (blob) => resolve([...new Uint8Array(await blob.arrayBuffer())]), 'image/jpeg')
  })`)) as number[]
  const exif = '45786966000049492a00080000000100120103000100000006000000' + '00000000'
  const block = Buffer.from(exif, 'hex')
  const size = Buffer.alloc(2)
  size.writeUInt16BE(block.length + 2)
  const jpeg = Buffer.from(wide)
  return Buffer.concat([
    jpeg.subarray(0, 2),
    Buffer.from([0xff, 0xe1]),
    size,
    block,
    jpeg.subarray(2),
  ])
}

for (const refuses of [false, true])
  test(`a collected file is still there after a reload${refuses ? ', in a browser that stores no files' : ''}`, async ({
    page,
    api,
  }) => {
    api.takesFiles = true
    // As Safari does in a private window.
    if (refuses)
      await page.addInitScript(`{
        const { put } = IDBObjectStore.prototype
        IDBObjectStore.prototype.put = function (value) {
          if (value.files.some(({ file }) => file)) throw new DOMException('no files here', 'UnknownError')
          return put.call(this, value)
        }
      }`)
    await openSignedIn(page, '/courses/3?open=cm:84')
    await page.getByLabel(/^Add files/).setInputFiles({
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 made up'),
    })
    const inStore = `new Promise((resolve) => {
      const opening = indexedDB.open('campuspulse-staging')
      opening.onsuccess = () => {
        const count = opening.result.transaction('stages').objectStore('stages').count()
        count.onsuccess = () => { opening.result.close(); resolve(count.result) }
      }
    })`
    await expect.poll(() => page.evaluate(inStore)).toBe(1)
    await page.reload()
    await expect(page.getByText('report.pdf')).toBeVisible()
    await page.getByRole('button', { name: 'Hand in 1 file' }).press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Hand in to Campus Virtual?' })
    await dialog.getByRole('button', { name: 'Hand in' }).press('Enter')
    await expect(page.getByText(/^Handed in, /)).toBeVisible()
  })

test('a photo taken with the phone turned stands upright in its PDF', async ({ page, api }) => {
  api.takesFiles = true
  await openSignedIn(page, '/courses/3?open=cm:84')
  await page.getByLabel(/^Add files/).setInputFiles({
    name: 'board.jpg',
    mimeType: 'image/jpeg',
    buffer: await sidewaysPhoto(page),
  })
  await page.getByRole('button', { name: 'Convert to PDF' }).click()
  await expect(page.getByText('Converted. Open it and check it before handing in.')).toBeVisible()
  await expect.poll(async () => (await staged(page)).map(({ name }) => name)).toEqual(['board.pdf'])
  const [pdf] = await staged(page)
  const { width, height } = (await PDFDocument.load(Uint8Array.from(pdf.bytes)))
    .getPage(0)
    .getSize()
  expect(height).toBeGreaterThan(width)
})

test('a PDF doesn’t lose symbols without the student knowing', async ({ page, api }) => {
  api.takesFiles = true
  await openSignedIn(page, '/courses/3?open=cm:84')
  await page.getByLabel(/^Add files/).setInputFiles({
    name: 'logic.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('a ⊕ b ∧ c, în română'),
  })
  await page.getByRole('button', { name: 'Convert to PDF' }).click()
  await expect(
    page.getByText(/^The PDF can't show these characters: ⊕ ∧ Make the PDF/),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Convert without them' }).click()
  await expect(page.getByText('Converted. Open it and check it before handing in.')).toBeVisible()
})
