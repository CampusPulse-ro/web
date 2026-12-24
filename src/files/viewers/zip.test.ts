import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { listZip, readEntry } from './zip'

/** A zip held in memory, whose first entry says that it unpacks to `size` bytes. */
function source(zip: Uint8Array, size?: number) {
  const bytes = zip.slice()
  const view = new DataView(bytes.buffer)
  if (size !== undefined)
    for (let at = 0; at + 28 < bytes.length; at++)
      if (view.getUint32(at, true) === 0x02014b50) {
        view.setUint32(at + 24, size, true)
        break
      }
  return {
    size: bytes.length,
    read: (from: number, length: number) => Promise.resolve(bytes.slice(from, from + length)),
  }
}

describe('a file in an archive', () => {
  const zip = zipSync({ 'notes.txt': strToU8('The first line') }, { level: 0 })

  it('is read', async () => {
    const [entry] = await listZip(source(zip))
    expect(new TextDecoder().decode(await readEntry(source(zip), entry))).toBe('The first line')
  })

  it('that says it is empty is, whatever it would unpack to', async () => {
    const packed = zipSync({ 'big.txt': new Uint8Array(1024 * 1024) })
    for (const archive of [zip, packed]) {
      const [entry] = await listZip(source(archive, 0))
      expect(await readEntry(source(archive, 0), entry)).toHaveLength(0)
    }
  })

  it('that isn’t packed counts by what is there', async () => {
    const [entry] = await listZip(source(zip, 10))
    await expect(
      readEntry(source(zip, 10), { ...entry, compressedSize: 201 * 1024 * 1024 }),
    ).rejects.toThrow('tooBig')
  })
})
