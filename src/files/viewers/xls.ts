/**
 * Excel 97–2003 workbooks (XLS, #127) as text cells, the values last saved in them, like `readXlsx`
 * (no formulas worked out), numbers by their cells' formats and how the cells look (#193). An XLS
 * file is a compound file (the OLE2 container: sectors, an allocation table, a directory) holding a
 * `Workbook` stream of BIFF8 records. Only what the sheet view needs is read: the sheets' names, the
 * shared strings, the number formats, fonts, cell formats and palette, the cell records, merged
 * cells and column widths. Older Excel (BIFF5, a `Book` stream) and encrypted workbooks throw: the
 * viewer then offers the print layout. Loaded only when an XLS file is opened.
 */
import { formatCode, formatValue } from './numberFormat'
import { INDEXED, isPlain, widthToPx, type CellLook, type Merge } from './sheetLooks'
import { MAX_COLS, MAX_ROWS, type Sheet } from './sheets'

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const END_OF_CHAIN = 0xfffffffe
const FREE = 0xffffffff

/** The named stream of a compound file, or null. */
function streamOf(bytes: Uint8Array, wanted: string[]): Uint8Array | null {
  if (bytes.length < 512 || SIGNATURE.some((b, i) => bytes[i] !== b))
    throw new Error('Not a compound file')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u32 = (at: number) => view.getUint32(at, true)
  const sectorSize = 1 << view.getUint16(0x1e, true)
  const miniSectorSize = 1 << view.getUint16(0x20, true)
  const miniCutoff = u32(0x38)
  const offsetOf = (sector: number) => (sector + 1) * sectorSize

  // The allocation table's sectors: 109 in the header, the rest in a chain of DIFAT sectors.
  const fatSectors: number[] = []
  for (let i = 0; i < 109; i++) {
    const sector = u32(0x4c + i * 4)
    if (sector !== FREE) fatSectors.push(sector)
  }
  const perSector = sectorSize / 4
  for (
    let difat = u32(0x44), left = u32(0x48);
    left > 0 && difat !== END_OF_CHAIN && difat !== FREE;
    left--
  ) {
    const at = offsetOf(difat)
    for (let i = 0; i < perSector - 1; i++) {
      const sector = u32(at + i * 4)
      if (sector !== FREE) fatSectors.push(sector)
    }
    difat = u32(at + (perSector - 1) * 4)
  }
  const fat: number[] = []
  for (const sector of fatSectors) {
    const at = offsetOf(sector)
    if (at + sectorSize > bytes.length) break
    for (let i = 0; i < perSector; i++) fat.push(u32(at + i * 4))
  }

  /** A chain of sectors (of `size` bytes each, from `table`), read by `read(sector)`. */
  const chain = (
    start: number,
    table: number[],
    size: number,
    read: (sector: number) => Uint8Array,
    length?: number,
  ) => {
    const parts: Uint8Array[] = []
    const seen = new Set<number>()
    for (let s = start; s !== END_OF_CHAIN && s !== FREE && s < table.length; s = table[s]) {
      if (seen.has(s)) throw new Error('A loop in the allocation table')
      seen.add(s)
      parts.push(read(s))
      if (length !== undefined && parts.length * size >= length) break
    }
    const out = new Uint8Array(parts.length * size)
    parts.forEach((part, i) => out.set(part, i * size))
    return length === undefined ? out : out.subarray(0, length)
  }
  const sector = (s: number) => bytes.subarray(offsetOf(s), offsetOf(s) + sectorSize)

  const directory = chain(u32(0x30), fat, sectorSize, sector)
  const dir = new DataView(directory.buffer, directory.byteOffset, directory.byteLength)
  let root: { start: number; size: number } | null = null
  let found: { start: number; size: number } | null = null
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const type = directory[at + 0x42]
    const nameLength = Math.max(0, dir.getUint16(at + 0x40, true) - 2)
    let name = ''
    for (let i = 0; i < nameLength; i += 2) name += String.fromCharCode(dir.getUint16(at + i, true))
    const entry = { start: dir.getUint32(at + 0x74, true), size: dir.getUint32(at + 0x78, true) }
    if (type === 5) root = entry
    else if (type === 2 && !found && wanted.includes(name)) found = entry
  }
  if (!found) return null
  if (found.size >= miniCutoff || !root)
    return chain(found.start, fat, sectorSize, sector, found.size)
  // A small stream lives in the mini stream (the root entry's stream), in 64-byte mini sectors.
  const miniFat = chain(u32(0x3c), fat, sectorSize, sector)
  const miniView = new DataView(miniFat.buffer, miniFat.byteOffset, miniFat.byteLength)
  const miniTable = Array.from({ length: miniFat.length / 4 }, (_, i) =>
    miniView.getUint32(i * 4, true),
  )
  const miniStream = chain(root.start, fat, sectorSize, sector, root.size)
  return chain(
    found.start,
    miniTable,
    miniSectorSize,
    (s) => miniStream.subarray(s * miniSectorSize, (s + 1) * miniSectorSize),
    found.size,
  )
}

/** A record: its type and its data, followed by the data of the CONTINUE records after it. */
interface Rec {
  type: number
  /** The record's data, then each CONTINUE's, as separate pieces (a string's characters can
      carry on in the next piece with a new byte saying their width). */
  pieces: Uint8Array[]
  /** Where the record starts in the stream (a sheet's BOF is found by it). */
  at: number
}

const CONTINUE = 0x003c

function records(stream: Uint8Array): Rec[] {
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength)
  const out: Rec[] = []
  for (let at = 0; at + 4 <= stream.length;) {
    const type = view.getUint16(at, true)
    const length = view.getUint16(at + 2, true)
    const data = stream.subarray(at + 4, Math.min(stream.length, at + 4 + length))
    if (type === CONTINUE && out.length) out[out.length - 1].pieces.push(data)
    else out.push({ type, pieces: [data], at })
    at += 4 + length
  }
  return out
}

/** Reads a record's pieces in order, across CONTINUE boundaries. */
class Reader {
  private piece = 0
  private at = 0
  private readonly pieces: Uint8Array[]
  constructor(pieces: Uint8Array[]) {
    this.pieces = pieces
  }
  private get current() {
    return this.pieces[this.piece]
  }
  /** Moves to the next piece when this one is used up. */
  private settle() {
    while (this.current && this.at >= this.current.length && this.piece < this.pieces.length - 1) {
      this.piece++
      this.at = 0
    }
  }
  get done() {
    this.settle()
    return !this.current || this.at >= this.current.length
  }
  u8(): number {
    this.settle()
    if (!this.current || this.at >= this.current.length) throw new Error('Past the record')
    return this.current[this.at++]
  }
  u16(): number {
    return this.u8() | (this.u8() << 8)
  }
  u32(): number {
    return (this.u16() | (this.u16() << 16)) >>> 0
  }
  skip(count: number) {
    for (let left = count; left > 0;) {
      this.settle()
      if (!this.current) return
      const step = Math.min(left, this.current.length - this.at)
      if (step <= 0) return
      this.at += step
      left -= step
    }
  }
  /** `count` characters, one byte each (`wide` false: Latin-1) or two (UTF-16). Where they carry
      on in the next piece, that piece starts with a byte giving their width again. */
  chars(count: number, wide: boolean): string {
    let out = ''
    let w = wide
    for (let i = 0; i < count; i++) {
      if (this.current && this.at >= this.current.length && this.piece < this.pieces.length - 1) {
        this.piece++
        this.at = 0
        w = (this.u8() & 1) === 1
      }
      out += String.fromCharCode(w ? this.u16() : this.u8())
    }
    return out
  }
  /** An XLUnicodeRichExtendedString (the shared strings; a STRING or LABEL's text). */
  richString(lengthBytes: 1 | 2): string {
    const count = lengthBytes === 1 ? this.u8() : this.u16()
    const flags = this.u8()
    const runs = flags & 0x08 ? this.u16() : 0
    const ext = flags & 0x04 ? this.u32() : 0
    const text = this.chars(count, (flags & 1) === 1)
    this.skip(runs * 4 + ext)
    return text
  }
}

const BOF = 0x0809
const EOF = 0x000a
const FILEPASS = 0x002f
const BOUNDSHEET = 0x0085
const SST = 0x00fc
const LABELSST = 0x00fd
const LABEL = 0x0204
const RSTRING = 0x00d6
const NUMBER = 0x0203
const RK = 0x027e
const MULRK = 0x00bd
const BOOLERR = 0x0205
const FORMULA = 0x0006
const STRING = 0x0207
const FORMAT = 0x041e
const FONT = 0x0031
const XF = 0x00e0
const PALETTE = 0x0092
const DATEMODE = 0x0022
const MERGEDCELLS = 0x00e5
const COLINFO = 0x007d
const BLANK = 0x0201
const MULBLANK = 0x00be
/** What may come between a FORMULA and its STRING: shared and array formulas, data tables. */
const KEEPS_PENDING = new Set([FORMULA, STRING, 0x04bc, 0x0221, 0x0236])

const ERRORS: Record<number, string> = {
  0x00: '#NULL!',
  0x07: '#DIV/0!',
  0x0f: '#VALUE!',
  0x17: '#REF!',
  0x1d: '#NAME?',
  0x24: '#NUM!',
  0x2a: '#N/A',
}

/** An RK number: a 30-bit integer or the top 30 bits of a double, maybe ×100. */
function rk(value: number): number {
  let n: number
  if (value & 2) n = value >> 2
  else {
    const view = new DataView(new ArrayBuffer(8))
    view.setUint32(4, value & 0xfffffffc, true)
    n = view.getFloat64(0, true)
  }
  return value & 1 ? n / 100 : n
}

interface Font {
  bold: boolean
  italic: boolean
  underline: boolean
  /** Its colour's index in the palette (64 and up: the system's, i.e. the default). */
  icv: number
}

interface CellFormat {
  ifnt: number
  ifmt: number
  /** Horizontal alignment: 1 left, 2 centre, 3 right, 6 centre across the selection. */
  alc: number
  /** The fill pattern (0 none) and its foreground colour. */
  fls: number
  icvFore: number
}

/**
 * An XLS workbook's worksheets (charts and macro sheets aren't): numbers by their cells' formats in
 * `locale` ("en-GB", "ro-RO"), and how the cells look (bold, italic, underlined, colours,
 * alignment), merged cells, column widths.
 */
export function readXls(bytes: Uint8Array, locale = 'en-GB'): Sheet[] {
  const stream = streamOf(bytes, ['Workbook', 'WORKBOOK', 'workbook'])
  if (!stream) {
    throw new Error(streamOf(bytes, ['Book', 'BOOK']) ? 'Excel 5 or older' : 'Not a workbook')
  }
  const all = records(stream)
  const first = all[0]
  if (!first || first.type !== BOF) throw new Error('Not a workbook')
  const version = new Reader(first.pieces).u16()
  if (version !== 0x0600) throw new Error('Excel 5 or older')

  const sheets: { name: string; at: number }[] = []
  let shared: string[] = []
  const own = new Map<number, string>()
  const fonts: Font[] = []
  const formats: CellFormat[] = []
  const palette = [...INDEXED]
  let date1904 = false
  for (const rec of all) {
    if (rec.type === EOF) break
    if (rec.type === FILEPASS) throw new Error('Encrypted')
    if (rec.type === FORMAT) {
      const r = new Reader(rec.pieces)
      const id = r.u16()
      own.set(id, r.richString(2))
    } else if (rec.type === FONT) {
      const r = new Reader(rec.pieces)
      r.u16() // height
      const flags = r.u16()
      const icv = r.u16()
      const weight = r.u16()
      r.u16() // super/subscript
      const underline = r.u8()
      fonts.push({
        bold: weight >= 700,
        italic: (flags & 2) !== 0,
        underline: underline !== 0,
        icv,
      })
    } else if (rec.type === XF) {
      const data = rec.pieces[0]
      if (data.length < 20) continue
      const view = new DataView(data.buffer, data.byteOffset, data.length)
      formats.push({
        ifnt: view.getUint16(0, true),
        ifmt: view.getUint16(2, true),
        alc: data[6] & 7,
        fls: (view.getUint32(14, true) >>> 26) & 0x3f,
        icvFore: view.getUint16(18, true) & 0x7f,
      })
    } else if (rec.type === PALETTE) {
      const r = new Reader(rec.pieces)
      const count = r.u16()
      for (let i = 0; i < count && 8 + i < 64; i++) {
        const [red, green, blue] = [r.u8(), r.u8(), r.u8()]
        r.u8()
        palette[8 + i] =
          `#${[red, green, blue].map((c) => c.toString(16).padStart(2, '0')).join('')}`
      }
    } else if (rec.type === DATEMODE) date1904 = new Reader(rec.pieces).u16() === 1
    if (rec.type === BOUNDSHEET) {
      const r = new Reader(rec.pieces)
      const at = r.u32()
      r.u8() // visibility: hidden sheets are shown too, as for XLSX
      const kind = r.u8()
      const name = r.richString(1)
      if (kind === 0) sheets.push({ name, at })
    } else if (rec.type === SST) {
      const r = new Reader(rec.pieces)
      r.u32()
      const unique = r.u32()
      shared = []
      for (let i = 0; i < unique && !r.done; i++) shared.push(r.richString(2))
    }
  }

  // Each cell format's number format and look, worked out once.
  const styles = new Map<number, { code: string; look: CellLook | undefined }>()
  const styleOf = (ixfe: number) => {
    const known = styles.get(ixfe)
    if (known) return known
    const xf = formats[ixfe]
    let style: { code: string; look: CellLook | undefined } = { code: 'General', look: undefined }
    if (xf) {
      // Font 4 doesn't exist in BIFF: the fonts after it are numbered one higher.
      const font = fonts[xf.ifnt >= 4 ? xf.ifnt - 1 : xf.ifnt]
      const look: CellLook = {
        bold: font?.bold || undefined,
        italic: font?.italic || undefined,
        underline: font?.underline || undefined,
        color: font && font.icv < 64 ? palette[font.icv] : undefined,
        fill: xf.fls && xf.icvFore < 64 ? palette[xf.icvFore] : undefined,
        align:
          xf.alc === 1
            ? 'left'
            : xf.alc === 2 || xf.alc === 6
              ? 'center'
              : xf.alc === 3
                ? 'right'
                : undefined,
      }
      style = { code: formatCode(xf.ifmt, own), look: isPlain(look) ? undefined : look }
    }
    styles.set(ixfe, style)
    return style
  }

  const byOffset = new Map(all.map((rec, i) => [rec.at, i]))
  return sheets.map(({ name, at }) => {
    const rows: string[][] = []
    const looks: (CellLook | undefined)[][] = []
    const merges: Merge[] = []
    const widths: (number | undefined)[] = []
    let anyLook = false
    let cut = false
    const put = (row: number, col: number, text: string, look?: CellLook) => {
      if (row >= MAX_ROWS || col >= MAX_COLS) {
        cut = true
        return
      }
      while (rows.length <= row) {
        rows.push([])
        looks.push([])
      }
      const cells = rows[row]
      while (cells.length < col) cells.push('')
      cells[col] = text
      if (look) {
        looks[row][col] = look
        anyLook = true
      }
    }
    /** A cell's text as its format shows it, with its look. */
    const putText = (row: number, col: number, ixfe: number, text: string) =>
      put(row, col, text, styleOf(ixfe).look)
    const putNumber = (row: number, col: number, ixfe: number, value: number) => {
      const { code, look } = styleOf(ixfe)
      if (!Number.isFinite(value)) return put(row, col, '', look)
      const shown = formatValue(value, code, locale, date1904)
      put(row, col, shown.text, {
        ...look,
        numeric: true,
        ...(shown.color ? { color: shown.color } : {}),
      })
    }
    const result = (): Sheet => ({
      name,
      rows,
      cut,
      ...(anyLook ? { looks } : {}),
      ...(merges.length ? { merges } : {}),
      ...(widths.some((w) => w !== undefined) ? { widths } : {}),
    })
    const start = byOffset.get(at)
    if (start === undefined) return result()
    // A formula's text result comes in the STRING record after it.
    let pending: [number, number, number] | null = null
    // A chart drawn on the sheet is a BOF…EOF of its own inside the sheet's.
    let nested = 0
    for (let i = start + 1; i < all.length; i++) {
      const rec = all[i]
      if (rec.type === BOF) nested++
      if (rec.type === EOF) {
        if (nested === 0) break
        nested--
        continue
      }
      if (nested > 0) continue
      const r = new Reader(rec.pieces)
      switch (rec.type) {
        case LABELSST: {
          const row = r.u16()
          const col = r.u16()
          const ixfe = r.u16()
          putText(row, col, ixfe, shared[r.u32()] ?? '')
          break
        }
        case LABEL:
        case RSTRING: {
          const row = r.u16()
          const col = r.u16()
          const ixfe = r.u16()
          putText(row, col, ixfe, r.richString(2))
          break
        }
        case NUMBER: {
          const row = r.u16()
          const col = r.u16()
          const ixfe = r.u16()
          const data = rec.pieces[0]
          putNumber(
            row,
            col,
            ixfe,
            new DataView(data.buffer, data.byteOffset + 6, 8).getFloat64(0, true),
          )
          break
        }
        case RK: {
          const row = r.u16()
          const col = r.u16()
          const ixfe = r.u16()
          putNumber(row, col, ixfe, rk(r.u32()))
          break
        }
        case MULRK: {
          const row = r.u16()
          const first = r.u16()
          const count = (rec.pieces[0].length - 6) / 6
          for (let c = 0; c < count; c++) {
            const ixfe = r.u16()
            putNumber(row, first + c, ixfe, rk(r.u32()))
          }
          break
        }
        case BLANK: {
          // An empty cell matters only for its fill.
          const row = r.u16()
          const col = r.u16()
          const look = styleOf(r.u16()).look
          if (look?.fill) put(row, col, '', look)
          break
        }
        case MULBLANK: {
          const row = r.u16()
          const first = r.u16()
          const count = (rec.pieces[0].length - 6) / 2
          for (let c = 0; c < count; c++) {
            const look = styleOf(r.u16()).look
            if (look?.fill) put(row, first + c, '', look)
          }
          break
        }
        case BOOLERR: {
          const row = r.u16()
          const col = r.u16()
          const ixfe = r.u16()
          const value = r.u8()
          putText(row, col, ixfe, r.u8() ? (ERRORS[value] ?? '#ERROR') : value ? 'TRUE' : 'FALSE')
          break
        }
        case FORMULA: {
          const row = r.u16()
          const col = r.u16()
          const ixfe = r.u16()
          const data = rec.pieces[0]
          const value = data.subarray(6, 14)
          if (value.length < 8) break
          if (value[6] === 0xff && value[7] === 0xff) {
            // Not a number: 0 a string (next record), 1 a boolean, 2 an error, 3 an empty string.
            if (value[0] === 0) pending = [row, col, ixfe]
            else if (value[0] === 1) putText(row, col, ixfe, value[2] ? 'TRUE' : 'FALSE')
            else if (value[0] === 2) putText(row, col, ixfe, ERRORS[value[2]] ?? '#ERROR')
            else putText(row, col, ixfe, '')
          } else
            putNumber(
              row,
              col,
              ixfe,
              new DataView(value.buffer, value.byteOffset, 8).getFloat64(0, true),
            )
          break
        }
        case STRING: {
          if (pending) putText(pending[0], pending[1], pending[2], r.richString(2))
          pending = null
          break
        }
        case MERGEDCELLS: {
          const count = r.u16()
          for (let m = 0; m < count && !r.done; m++) {
            const firstRow = r.u16()
            const lastRow = r.u16()
            const firstCol = r.u16()
            const lastCol = r.u16()
            if (
              firstRow < MAX_ROWS &&
              firstCol < MAX_COLS &&
              lastRow >= firstRow &&
              lastCol >= firstCol
            )
              merges.push({
                row: firstRow,
                col: firstCol,
                rows: lastRow - firstRow + 1,
                cols: lastCol - firstCol + 1,
              })
          }
          break
        }
        case COLINFO: {
          const first = r.u16()
          const last = Math.min(r.u16(), MAX_COLS - 1)
          const width = r.u16() / 256
          r.u16() // its cell format
          const hidden = (r.u16() & 1) === 1
          if (!hidden && width > 0) for (let c = first; c <= last; c++) widths[c] = widthToPx(width)
          break
        }
      }
      if (!KEEPS_PENDING.has(rec.type)) pending = null
    }
    return result()
  })
}
