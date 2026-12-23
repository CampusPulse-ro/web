import { describe, expect, it } from 'vitest'
import { jpegOrientation } from './exif'
import { missingIn, plainSpaces, wrap } from './textLayout'

describe('text as a PDF', () => {
  const latin = (code: number) => code < 0x250
  it('names what its font can’t draw, once each', () => {
    expect(missingIn('a ⊕ b ∧ c ⊕ d, și ¬e\n\t x ∈ ℝ', latin)).toEqual(['⊕', '∧', '∈', 'ℝ'])
  })

  it('doesn’t count what shows nothing', () => {
    expect(missingIn('\ufeffa\u200bb\u00adc\ufe0f\r\n', latin)).toEqual([])
  })

  it('keeps words apart, whatever space is between them', () => {
    expect(plainSpaces('a\u2003b\u2009c\u00a0d\u3000e\u000bf\r\ng\u2028h')).toBe(
      'a b c d e f\ng\nh',
    )
    expect(plainSpaces('\ufeff\tif x:\r')).toBe('\ufeff    if x:\n')
  })

  /** Every character one wide. */
  const lines = (line: string, width: number, code = false) =>
    wrap(line, { width, widthOf: (part) => [...part].length, code })

  it('wraps prose at words', () => {
    expect(lines('one two three four', 9)).toEqual(['one two', 'three', 'four'])
    expect(lines('fits', 9)).toEqual(['fits'])
  })

  it('breaks a word that is longer than the page is wide', () => {
    const link = 'https://cv.upt.ro/mod/assign'
    const out = lines(`see ${link} now`, 10)
    expect(out.every((line) => line.length <= 10)).toBe(true)
    // The space at a break isn't needed any more.
    expect(out.join('').replaceAll(' ', '')).toBe(`see${link}now`)
  })

  it('cuts code where the page ends, and keeps every character', () => {
    const code = '    for (int i = 0; i < n; i++) total += values[i];'
    const out = lines(code, 12, true)
    expect(out.join('')).toBe(code)
    expect(Math.max(...out.map((line) => line.length))).toBeLessThanOrEqual(12)
  })
})

describe('how a photo was held', () => {
  /** A JPEG with an EXIF block that says so, after another block. */
  function photo(orientation: number, little: boolean) {
    const view = new DataView(new ArrayBuffer(60))
    view.setUint16(0, 0xffd8)
    view.setUint16(2, 0xffe0)
    view.setUint16(4, 4)
    view.setUint16(8, 0xffe1)
    view.setUint16(10, 34)
    view.setUint32(12, 0x45786966)
    const tiff = 18
    view.setUint16(tiff, little ? 0x4949 : 0x4d4d)
    view.setUint16(tiff + 2, 42, little)
    view.setUint32(tiff + 4, 8, little)
    view.setUint16(tiff + 8, 1, little)
    view.setUint16(tiff + 10, 0x0112, little)
    view.setUint16(tiff + 12, 3, little)
    view.setUint32(tiff + 14, 1, little)
    view.setUint16(tiff + 18, orientation, little)
    return view.buffer
  }

  it.each([true, false])('is read from its EXIF (little-endian: %s)', (little) => {
    expect(jpegOrientation(photo(6, little))).toBe(6)
    expect(jpegOrientation(photo(1, little))).toBe(1)
  })

  it('is “as stored” for anything that doesn’t say', () => {
    expect(jpegOrientation(new ArrayBuffer(0))).toBe(1)
    expect(jpegOrientation(new TextEncoder().encode('not a photo').buffer)).toBe(1)
    expect(jpegOrientation(photo(6, true).slice(0, 30))).toBe(1)
  })
})
