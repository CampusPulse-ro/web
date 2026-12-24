import { strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { drawnParts, heaviest } from './docxParts'
import { readXlsx } from './sheets'
import { unpack } from './unpack'

const MB = 1024 * 1024
const STORED = { level: 0 } as const

/** The same zip, saying that its first entry unpacks to this many bytes. */
function saying(zip: Uint8Array, size: number): Uint8Array {
  const said = zip.slice()
  const view = new DataView(said.buffer)
  for (let at = 0; at + 28 < said.length; at++)
    if (view.getUint32(at, true) === 0x02014b50) {
      view.setUint32(at + 24, size, true)
      break
    }
  return said
}

describe('an office file', () => {
  it('that unpacks to too much is refused before it is unpacked', async () => {
    const book = saying(zipSync({ 'xl/workbook.xml': new Uint8Array(9) }, STORED), 41 * MB)
    await expect(readXlsx(book)).rejects.toThrow('Too big to show')
    const text = saying(zipSync({ 'word/document.xml': new Uint8Array(9) }, STORED), 13 * MB)
    await expect(drawnParts(text)).rejects.toThrow('Too big to show')
    const pictures = saying(zipSync({ 'word/media/a.png': new Uint8Array(9) }, STORED), 101 * MB)
    await expect(drawnParts(pictures)).rejects.toThrow('Too big to show')
  })

  it('that says less than it unpacks to gives no more than it said', async () => {
    const zip = saying(zipSync({ 'a.xml': new Uint8Array(5 * MB).fill(65) }), 1000)
    const parts = await unpack(zip, () => true).catch(() => null)
    expect(parts?.['a.xml'].length ?? 0).toBeLessThanOrEqual(1000)
  })

  it('that isn’t packed counts by what is there, whatever it says', async () => {
    const zip = saying(zipSync({ 'word/document.xml': new Uint8Array(13 * MB) }, STORED), 0)
    await expect(drawnParts(zip)).rejects.toThrow('Too big to show')
  })

  it('with too much to read is refused', async () => {
    const book = zipSync({ 'xl/workbook.xml': strToU8('<c/>'.repeat(3_000_001)) })
    await expect(readXlsx(book)).rejects.toThrow('Too much to show')
  })

  it('is drawn without the pages and programs in it', async () => {
    const parts = await drawnParts(
      zipSync({
        'word/document.xml': strToU8('<w:document/>'),
        'word/media/image1.png': strToU8('x'),
        'word/afchunk.html': strToU8('<p>x</p>'),
        'word/afchunk.mht': strToU8('x'),
        'word/vbaProject.bin': strToU8('x'),
        'word/embeddings/oleObject1.bin': strToU8('x'),
      }),
    )
    expect(Object.keys(unzipSync(parts))).toEqual(['word/document.xml', 'word/media/image1.png'])
  })

  it('that is more than a browser can lay out is refused', async () => {
    const nested = (n: number): string =>
      n ? `<w:tbl><w:tblPr/><w:tr><w:tc>${nested(n - 1)}</w:tc></w:tr></w:tbl>` : ''
    expect(heaviest(nested(3) + '<w:tbl />' + nested(2)).deepest).toBe(3)
    const spaced = '<w:p w:rsidR="0"/><w:p ><w:r/><w:r/></w:p ><w:sectPr/>'
    expect(heaviest(spaced)).toEqual({ longest: 3, deepest: 0 })
    const draws = (text: string) =>
      drawnParts(zipSync({ 'word/document.xml': strToU8(text) })).then(
        () => true,
        () => false,
      )
    expect(await draws(nested(6))).toBe(true)
    expect(await draws(nested(7))).toBe(false)
    expect(await draws(`<w:p>${'<w:r/>'.repeat(9_000)}</w:p>`)).toBe(true)
    expect(await draws(`<w:p>${'<w:r/>'.repeat(11_000)}</w:p>`)).toBe(false)
    expect(await draws('<w:p></w:p>'.repeat(190_000))).toBe(true)
    expect(await draws('<w:p></w:p>'.repeat(210_000))).toBe(false)
  })

  it('is looked through in a time that grows with its length, whatever is in it', () => {
    // Tags that begin and never end; looking for each one's end through all the rest would take minutes.
    for (const begun of ['<w:p ', '<w:tbl ', '</w:p ', '<w:p', '<a:']) {
      const began = performance.now()
      heaviest(begun.repeat((2 * MB) / begun.length))
      expect(performance.now() - began).toBeLessThan(2000)
    }
  })
})
