/**
 * How a spreadsheet cell looks, as the sheet view draws it: bold, italic, underlined, its text and
 * fill colours, its alignment; merged cells and column widths. Shared by the XLSX, XLS and ODS
 * readers. Colours are CSS (`#rrggbb`).
 */
export interface CellLook {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** The text's own colour (none: the view's). */
  color?: string
  /** The cell's fill (none: the view's background). */
  fill?: string
  align?: 'left' | 'center' | 'right'
  /** A number, a date or a time (spreadsheets right-align those). */
  numeric?: boolean
}

/** Nothing to draw differently from a plain cell. */
export const isPlain = (look: CellLook) =>
  !look.bold && !look.italic && !look.underline && !look.color && !look.fill && !look.align

/** Cells merged into one: its top-left cell, and how many rows and columns it covers. */
export interface Merge {
  row: number
  col: number
  rows: number
  cols: number
}

/** "A1:C3" → its merge; null for anything else. */
export function mergeOfRef(ref: string): Merge | null {
  const match = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref.toUpperCase())
  if (!match) return null
  const col = columnIndex(match[1])
  const row = Number(match[2]) - 1
  const lastCol = columnIndex(match[3])
  const lastRow = Number(match[4]) - 1
  if (lastRow < row || lastCol < col) return null
  return { row, col, rows: lastRow - row + 1, cols: lastCol - col + 1 }
}

/** `C` → 2 (0-based). */
export function columnIndex(letters: string): number {
  let n = 0
  for (const char of letters) n = n * 26 + (char.charCodeAt(0) - 64)
  return n - 1
}

/** Excel's column width (characters of the default font) in CSS pixels. */
export const widthToPx = (characters: number) => Math.round(characters * 7 + 5)

/** An ODF length ("2.258cm", "0.889in", "64pt") in CSS pixels. */
export function lengthToPx(length: string): number | undefined {
  const match = /^([\d.]+)(cm|mm|in|pt|pc|px)$/.exec(length.trim())
  if (!match) return undefined
  const value = Number(match[1])
  const per: Record<string, number> = { cm: 37.795, mm: 3.7795, in: 96, pt: 96 / 72, pc: 16, px: 1 }
  return Math.round(value * per[match[2]])
}

/** Relative luminance of `#rrggbb` (0 black, 1 white). */
export function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/**
 * The colours a cell is drawn with in the dark view: a fill keeps the file's colours (its text black
 * unless the file says otherwise, as in Excel); without a fill, a text colour too dark to read on the
 * view's background gives way to the view's own.
 */
export function drawnColors(look: CellLook): { color?: string; background?: string } {
  if (look.fill) return { background: look.fill, color: look.color ?? '#000000' }
  if (look.color && luminance(look.color) >= 0.12) return { color: look.color }
  return {}
}

/** Excel's 64 indexed colours (the default palette; 8–63 as in BIFF8's). */
export const INDEXED: string[] = [
  '#000000',
  '#ffffff',
  '#ff0000',
  '#00ff00',
  '#0000ff',
  '#ffff00',
  '#ff00ff',
  '#00ffff',
  '#000000',
  '#ffffff',
  '#ff0000',
  '#00ff00',
  '#0000ff',
  '#ffff00',
  '#ff00ff',
  '#00ffff',
  '#800000',
  '#008000',
  '#000080',
  '#808000',
  '#800080',
  '#008080',
  '#c0c0c0',
  '#808080',
  '#9999ff',
  '#993366',
  '#ffffcc',
  '#ccffff',
  '#660066',
  '#ff8080',
  '#0066cc',
  '#ccccff',
  '#000080',
  '#ff00ff',
  '#ffff00',
  '#00ffff',
  '#800080',
  '#800000',
  '#008080',
  '#0000ff',
  '#00ccff',
  '#ccffff',
  '#ccffcc',
  '#ffff99',
  '#99ccff',
  '#ff99cc',
  '#cc99ff',
  '#ffcc99',
  '#3366ff',
  '#33cccc',
  '#99cc00',
  '#ffcc00',
  '#ff9900',
  '#ff6600',
  '#666699',
  '#969696',
  '#003366',
  '#339966',
  '#003300',
  '#333300',
  '#993300',
  '#993366',
  '#333399',
  '#333333',
]

/** A colour lightened (tint > 0) or darkened (tint < 0), as Excel's theme tints do. */
export function tinted(hex: string, tint: number): string {
  if (!tint) return hex
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16)
    const v = tint < 0 ? c * (1 + tint) : c + (255 - c) * tint
    return Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(1)}${channel(3)}${channel(5)}`
}
