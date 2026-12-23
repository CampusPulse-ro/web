import { describe, expect, it } from 'vitest'
import { readXls } from './xls'

/** Little-endian bytes: `[size, value]` pairs, strings (one byte a character) and byte arrays. */
type Part = [1 | 2 | 4 | 8, number] | string | number[]
const bytes = (...parts: Part[]) =>
  parts.flatMap((part) => {
    if (typeof part === 'string') return [...part].map((char) => char.charCodeAt(0))
    if (part.length !== 2 || ![1, 2, 4, 8].includes(part[0])) return part as number[]
    const [size, value] = part
    const view = new DataView(new ArrayBuffer(8))
    if (size === 8) view.setFloat64(0, value, true)
    else view.setUint32(0, value, true)
    return [...new Uint8Array(view.buffer, 0, size)]
  })
const record = (type: number, ...parts: Part[]) => {
  const data = bytes(...parts)
  return [...bytes([2, type], [2, data.length]), ...data]
}

/** A compound file with one stream, in sectors of 512 bytes: the table, the directory, the stream. */
function compound(name: string, stream: number[]) {
  const sectors = Math.ceil(stream.length / 512)
  const file = new Uint8Array(512 * (3 + sectors))
  const view = new DataView(file.buffer)
  file.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
  view.setUint16(0x1e, 9, true)
  view.setUint16(0x20, 6, true)
  view.setUint32(0x30, 1, true)
  view.setUint32(0x44, 0xfffffffe, true)
  for (let i = 0; i < 109; i++) view.setUint32(0x4c + i * 4, i ? 0xffffffff : 0, true)
  for (let i = 0; i < 128; i++) {
    const next = i < 2 || i === sectors + 1 ? 0xfffffffe : i < sectors + 1 ? i + 1 : 0xffffffff
    view.setUint32(512 + i * 4, next, true)
  }
  ;[...name].forEach((char, i) => view.setUint16(1024 + i * 2, char.charCodeAt(0), true))
  view.setUint16(1024 + 0x40, (name.length + 1) * 2, true)
  file[1024 + 0x42] = 2
  view.setUint32(1024 + 0x74, 2, true)
  view.setUint32(1024 + 0x78, stream.length, true)
  file.set(stream, 1536)
  return file
}

const BOF = 0x0809
const EOF = record(0x000a)
const bof = record(BOF, [2, 0x0600], [2, 0x0005], [4, 0], [4, 0], [4, 0])
const font = (weight: number, color: number) =>
  record(0x0031, [2, 200], [2, 0], [2, color], [2, weight], [2, 0], [4, 0], [2, 0])
const format = (fontIndex: number, number: number, align = 0) =>
  record(0x00e0, [2, fontIndex], [2, number], [2, 0], [1, align], [1, 0], [4, 0], [4, 0], [4, 0])

/** A workbook with one sheet, "Note". `globals` come after its fonts and formats. */
function workbook(globals: number[], cells: number[]) {
  const before = [...bof, ...globals]
  const at = before.length + record(0x0085, [4, 0], [2, 0], [1, 4], [1, 0], 'Note').length
  return compound('Workbook', [
    ...before,
    ...record(0x0085, [4, at + EOF.length], [2, 0], [1, 4], [1, 0], 'Note'),
    ...EOF,
    ...bof,
    ...cells,
    ...EOF,
  ])
}

const looks = [
  ...font(400, 0x7fff),
  ...font(700, 10),
  ...record(0x041e, [2, 164], [2, 7], [1, 0], '0.0" V"'),
  ...format(0, 0),
  ...format(1, 0, 2),
  ...format(0, 164),
  ...format(0, 14),
  ...format(0, 2),
]

describe('XLS', () => {
  it('reads shared strings, also one carried on in the next record in wide characters', () => {
    const strings = [
      ...record(0x00fc, [4, 2], [4, 2], [2, 7], [1, 0], 'Student', [2, 5], [1, 0], 'Io'),
      ...record(0x003c, [1, 1], [2, 0x021b], [2, 0x0103], [2, 0x21]),
    ]
    const [sheet] = readXls(
      workbook(
        [...looks, ...strings],
        [
          ...record(0x00fd, [2, 0], [2, 0], [2, 1], [4, 0]),
          ...record(0x00fd, [2, 1], [2, 1], [2, 0], [4, 1]),
        ],
      ),
    )
    expect(sheet.name).toBe('Note')
    expect(sheet.rows).toEqual([['Student'], ['', 'Ioță!']])
    expect(sheet.looks?.[0][0]).toEqual({ bold: true, color: '#ff0000', align: 'center' })
    expect(sheet.cut).toBe(false)
  })

  it('reads numbers as their formats show them, in the language of the app', () => {
    const cells = [
      ...record(0x0203, [2, 0], [2, 0], [2, 2], [8, 3.25]),
      ...record(0x0203, [2, 0], [2, 1], [2, 3], [8, 45_292]),
      // An RK number: 1234 / 100, with two decimals.
      ...record(0x027e, [2, 0], [2, 2], [2, 4], [4, ((1234 << 2) | 3) >>> 0]),
    ]
    expect(readXls(workbook(looks, cells))[0].rows).toEqual([['3.3 V', '1 Jan 2024', '12.34']])
    expect(readXls(workbook(looks, cells), 'ro-RO')[0].rows[0][2]).toBe('12,34')
  })

  it('reads yes and no, errors, and a formula by its last result', () => {
    const cells = [
      ...record(0x0205, [2, 0], [2, 0], [2, 0], [1, 1], [1, 0]),
      ...record(0x0205, [2, 0], [2, 1], [2, 0], [1, 0x07], [1, 1]),
      ...record(0x0006, [2, 0], [2, 2], [2, 0], [8, 9.5], [2, 0], [4, 0], [2, 0]),
      ...record(
        0x0006,
        [2, 0],
        [2, 3],
        [2, 0],
        [0, 0, 0, 0, 0, 0, 0xff, 0xff],
        [2, 0],
        [4, 0],
        [2, 0],
      ),
      ...record(0x0207, [2, 5], [1, 0], 'Admis'),
    ]
    expect(readXls(workbook(looks, cells))[0].rows).toEqual([['TRUE', '#DIV/0!', '9.5', 'Admis']])
  })

  it('reads merged cells', () => {
    const [sheet] = readXls(workbook(looks, record(0x00e5, [2, 1], [2, 0], [2, 1], [2, 0], [2, 2])))
    expect(sheet.merges).toEqual([{ row: 0, col: 0, rows: 2, cols: 3 }])
  })

  it('refuses what it cannot read, so the viewer can offer the print layout', () => {
    expect(() => readXls(new Uint8Array(600))).toThrow('Not a compound file')
    expect(() => readXls(compound('Book', bof))).toThrow('Excel 5 or older')
    expect(() => readXls(compound('WordDocument', bof))).toThrow('Not a workbook')
    expect(() => readXls(workbook(record(0x002f, [2, 1]), []))).toThrow('Encrypted')
  })
})
