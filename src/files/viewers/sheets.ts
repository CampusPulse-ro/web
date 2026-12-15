import { formatCode, formatValue } from './numberFormat'
import {
  INDEXED,
  isPlain,
  lengthToPx,
  mergeOfRef,
  tinted,
  widthToPx,
  type CellLook,
  type Merge,
} from './sheetLooks'

/** A sheet as text cells, rows of columns, with how they look where the file says. */
export interface Sheet {
  name: string
  rows: string[][]
  /** It had more rows or columns than are shown. */
  cut: boolean
  /** Each cell's look, beside `rows` (none: plain). */
  looks?: (CellLook | undefined)[][]
  merges?: Merge[]
  /** Column widths in CSS pixels (none: as wide as their text). */
  widths?: (number | undefined)[]
}

/** What a sheet view shows at most (a bigger one says so and offers Download). */
export const MAX_ROWS = 2000
export const MAX_COLS = 200

/** CSV or TSV, quotes and all; the delimiter guessed from the first line (`,`, `;` or a tab). */
export function parseCsv(text: string): Sheet {
  const first = text.slice(0, text.indexOf('\n') >>> 0)
  const delimiter = [',', ';', '\t'].sort(
    (a, b) => first.split(b).length - first.split(a).length,
  )[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let cut = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"' && cell === '') quoted = true
    else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      if (rows.length >= MAX_ROWS) {
        cut = i < text.length - 1
        break
      }
    } else cell += char
  }
  if (!cut && (cell || row.length)) {
    row.push(cell)
    rows.push(row)
  }
  return { name: '', rows: rows.map((r) => r.slice(0, MAX_COLS)), cut }
}

/** `B3` → column 1 (0-based). */
function columnOf(ref: string): number {
  let n = 0
  for (const char of ref.replace(/\d+$/, '')) n = n * 26 + (char.charCodeAt(0) - 64)
  return n - 1
}

const parse = (xml: Uint8Array) =>
  new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml')

/** The text of an element's `t` descendants (a shared string, rich text included). */
const textOf = (element: Element) =>
  [...element.getElementsByTagName('t')].map((t) => t.textContent ?? '').join('')

/** A colour element of styles.xml (`rgb`, `theme` + `tint`, `indexed`) as CSS, or none. */
function xlsxColor(element: Element | null | undefined, theme: string[]): string | undefined {
  if (!element) return undefined
  const rgb = element.getAttribute('rgb')
  const tint = Number(element.getAttribute('tint') ?? 0)
  if (rgb && /^[0-9a-f]{8}$/i.test(rgb)) return `#${rgb.slice(2).toLowerCase()}`
  if (rgb && /^[0-9a-f]{6}$/i.test(rgb)) return `#${rgb.toLowerCase()}`
  const themed = element.getAttribute('theme')
  if (themed !== null) {
    const base = theme[Number(themed)]
    return base ? tinted(base, tint) : undefined
  }
  const indexed = element.getAttribute('indexed')
  if (indexed !== null) return INDEXED[Number(indexed)]
  return undefined
}

/** The theme's colours in Excel's index order: lt1, dk1, lt2, dk2, accent 1–6, links. */
function xlsxTheme(xml: Uint8Array | undefined): string[] {
  if (!xml) return []
  const scheme = parse(xml).getElementsByTagName('a:clrScheme')[0]
  if (!scheme) return []
  const colour = (name: string) => {
    const element = scheme.getElementsByTagName(`a:${name}`)[0]
    const srgb = element?.getElementsByTagName('a:srgbClr')[0]?.getAttribute('val')
    const sys = element?.getElementsByTagName('a:sysClr')[0]?.getAttribute('lastClr')
    const value = srgb ?? sys
    return value ? `#${value.toLowerCase()}` : ''
  }
  return [
    'lt1',
    'dk1',
    'lt2',
    'dk2',
    'accent1',
    'accent2',
    'accent3',
    'accent4',
    'accent5',
    'accent6',
    'hlink',
    'folHlink',
  ].map(colour)
}

interface XlsxStyle {
  code: string
  look: CellLook
}

/** styles.xml's cell formats (`cellXfs`): each one's number format and look. */
function xlsxStyles(xml: Uint8Array | undefined, theme: string[]): XlsxStyle[] {
  if (!xml) return []
  const doc = parse(xml)
  const own = new Map(
    [...doc.getElementsByTagName('numFmt')].map((f) => [
      Number(f.getAttribute('numFmtId')),
      f.getAttribute('formatCode') ?? 'General',
    ]),
  )
  const direct = (parent: Element | undefined, name: string) =>
    parent ? [...parent.children].filter((c) => c.tagName === name) : []
  const fonts = direct(doc.getElementsByTagName('fonts')[0], 'font').map((font) => {
    const on = (name: string) => {
      const element = direct(font, name)[0]
      return (
        !!element && element.getAttribute('val') !== '0' && element.getAttribute('val') !== 'false'
      )
    }
    const underline = direct(font, 'u')[0]
    const colorElement = direct(font, 'color')[0]
    // The theme's dark text colour (dk1) is the default, not a choice.
    const color =
      colorElement?.getAttribute('theme') === '1' ? undefined : xlsxColor(colorElement, theme)
    return {
      bold: on('b') || undefined,
      italic: on('i') || undefined,
      underline: (!!underline && underline.getAttribute('val') !== 'none') || undefined,
      color,
    }
  })
  const fills = direct(doc.getElementsByTagName('fills')[0], 'fill').map((fill) => {
    const pattern = direct(fill, 'patternFill')[0]
    if (!pattern || (pattern.getAttribute('patternType') ?? 'none') === 'none') return undefined
    return (
      xlsxColor(direct(pattern, 'fgColor')[0], theme) ??
      xlsxColor(direct(pattern, 'bgColor')[0], theme)
    )
  })
  return direct(doc.getElementsByTagName('cellXfs')[0], 'xf').map((xf) => {
    const font = fonts[Number(xf.getAttribute('fontId') ?? 0)] ?? {}
    const fill = fills[Number(xf.getAttribute('fillId') ?? 0)]
    const horizontal = direct(xf, 'alignment')[0]?.getAttribute('horizontal')
    const align =
      horizontal === 'center' || horizontal === 'centerContinuous'
        ? 'center'
        : horizontal === 'right'
          ? 'right'
          : horizontal === 'left'
            ? 'left'
            : undefined
    return {
      code: formatCode(Number(xf.getAttribute('numFmtId') ?? 0), own),
      look: { ...font, fill, align },
    }
  })
}

/**
 * An Excel workbook's sheets (XLSX: a zip of XML), as the values last saved in it (no formulas are
 * worked out), numbers by their cells' formats in `locale` ("en-GB", "ro-RO"), and how the cells
 * look: bold, italic, underlined, colours, alignment, merged cells, column widths.
 */
export async function readXlsx(bytes: Uint8Array, locale = 'en-GB'): Promise<Sheet[]> {
  const { unzipSync } = await import('fflate')
  const files = unzipSync(bytes, {
    filter: (file) =>
      (file.name.startsWith('xl/') && file.name.endsWith('.xml')) || file.name.endsWith('.rels'),
  })
  const workbook = files['xl/workbook.xml']
  if (!workbook) throw new Error('Not a workbook')
  const book = parse(workbook)
  const pr = book.getElementsByTagName('workbookPr')[0]
  const date1904 = pr?.getAttribute('date1904') === '1' || pr?.getAttribute('date1904') === 'true'
  const rels = files['xl/_rels/workbook.xml.rels']
  const targets = new Map(
    rels
      ? [...parse(rels).getElementsByTagName('Relationship')].map((r) => [
          r.getAttribute('Id') ?? '',
          r.getAttribute('Target') ?? '',
        ])
      : [],
  )
  const shared = files['xl/sharedStrings.xml']
    ? [...parse(files['xl/sharedStrings.xml']).getElementsByTagName('si')].map(textOf)
    : []
  const theme = xlsxTheme(files['xl/theme/theme1.xml'])
  const styles = xlsxStyles(files['xl/styles.xml'], theme)
  const sheets: Sheet[] = []
  for (const sheet of book.getElementsByTagName('sheet')) {
    const id = sheet.getAttribute('r:id') ?? ''
    const target = (targets.get(id) ?? '').replace(/^\/?xl\//, '').replace(/^\//, '')
    const xml = files[`xl/${target}`]
    if (!xml) continue
    const doc = parse(xml)
    const rows: string[][] = []
    const looks: (CellLook | undefined)[][] = []
    let anyLook = false
    let cut = false
    for (const rowElement of doc.getElementsByTagName('row')) {
      const index = Number(rowElement.getAttribute('r') ?? rows.length + 1) - 1
      if (index >= MAX_ROWS) {
        cut = true
        break
      }
      while (rows.length < index) {
        rows.push([])
        looks.push([])
      }
      const row: string[] = []
      const rowLooks: (CellLook | undefined)[] = []
      for (const cell of rowElement.getElementsByTagName('c')) {
        const column = columnOf(cell.getAttribute('r') ?? '')
        if (column >= MAX_COLS) {
          cut = true
          continue
        }
        const type = cell.getAttribute('t')
        const value = cell.getElementsByTagName('v')[0]?.textContent ?? ''
        const style = styles[Number(cell.getAttribute('s') ?? 0)]
        let look: CellLook | undefined =
          style && !isPlain(style.look) ? { ...style.look } : undefined
        let text: string
        if (type === 's') text = shared[Number(value)] ?? ''
        else if (type === 'inlineStr') text = textOf(cell)
        else if (type === 'b') text = value === '1' ? 'TRUE' : value ? 'FALSE' : ''
        else if (type === 'str' || type === 'e') text = value
        else if (value !== '' && Number.isFinite(Number(value))) {
          const formatted = formatValue(Number(value), style?.code ?? 'General', locale, date1904)
          text = formatted.text
          look = { ...look, numeric: true, ...(formatted.color ? { color: formatted.color } : {}) }
        } else text = value
        const at = column >= 0 ? column : row.length
        while (row.length < at) row.push('')
        row[at] = text
        if (look) {
          rowLooks[at] = look
          anyLook = true
        }
      }
      rows.push(row)
      looks.push(rowLooks)
    }
    const merges = [...doc.getElementsByTagName('mergeCell')]
      .map((m) => mergeOfRef(m.getAttribute('ref') ?? ''))
      .filter((m): m is Merge => m !== null && m.row < MAX_ROWS && m.col < MAX_COLS)
    const widths: (number | undefined)[] = []
    for (const col of doc.getElementsByTagName('col')) {
      const width = Number(col.getAttribute('width'))
      if (!width || col.getAttribute('hidden') === '1') continue
      const min = Number(col.getAttribute('min') ?? 1) - 1
      const max = Math.min(Number(col.getAttribute('max') ?? min + 1) - 1, MAX_COLS - 1)
      for (let i = min; i <= max; i++) widths[i] = widthToPx(width)
    }
    sheets.push({
      name: sheet.getAttribute('name') ?? `Sheet ${sheets.length + 1}`,
      rows,
      cut,
      ...(anyLook ? { looks } : {}),
      ...(merges.length ? { merges } : {}),
      ...(widths.length ? { widths } : {}),
    })
  }
  return sheets
}

/** content.xml's automatic cell and column styles: each cell style's look, each column's width. */
function odsStyles(doc: Document) {
  const cells = new Map<string, CellLook>()
  const columns = new Map<string, number>()
  /** Each cell style's number format (its data style's name). */
  const data = new Map<string, string>()
  for (const style of doc.getElementsByTagName('style:style')) {
    const name = style.getAttribute('style:name') ?? ''
    const family = style.getAttribute('style:family')
    if (family === 'table-column') {
      const width = style
        .getElementsByTagName('style:table-column-properties')[0]
        ?.getAttribute('style:column-width')
      const px = width ? lengthToPx(width) : undefined
      if (px) columns.set(name, px)
      continue
    }
    if (family !== 'table-cell') continue
    const dataStyle = style.getAttribute('style:data-style-name')
    if (dataStyle) data.set(name, dataStyle)
    const text = style.getElementsByTagName('style:text-properties')[0]
    const cell = style.getElementsByTagName('style:table-cell-properties')[0]
    const paragraph = style.getElementsByTagName('style:paragraph-properties')[0]
    const color = text?.getAttribute('fo:color') ?? undefined
    const background = cell?.getAttribute('fo:background-color') ?? undefined
    const underline = text?.getAttribute('style:text-underline-style')
    const align = paragraph?.getAttribute('fo:text-align')
    const look: CellLook = {
      bold: text?.getAttribute('fo:font-weight') === 'bold' || undefined,
      italic: text?.getAttribute('fo:font-style') === 'italic' || undefined,
      underline: (!!underline && underline !== 'none') || undefined,
      // Black is the default text colour, not a choice.
      color:
        color && /^#[0-9a-f]{6}$/i.test(color) && color.toLowerCase() !== '#000000'
          ? color.toLowerCase()
          : undefined,
      fill: background && /^#[0-9a-f]{6}$/i.test(background) ? background.toLowerCase() : undefined,
      align:
        align === 'center'
          ? 'center'
          : align === 'end' || align === 'right'
            ? 'right'
            : align === 'start' || align === 'left'
              ? 'left'
              : undefined,
    }
    if (!isPlain(look)) cells.set(name, look)
  }
  return { cells, columns, data }
}

/** An ODF number format (`number:number-style`, `-percentage-style`, `-currency-style`), simplified. */
interface OdsNumberStyle {
  decimals: number
  minDecimals: number
  grouping: boolean
  /** Text and currency symbols before the number, and after it ("%", " lei"). */
  before: string
  after: string
  /** Shown as a negative number's absolute value (the format writes its own "-"). */
  ownMinus: boolean
  color?: string
  /** Conditions choosing another of these styles ("value()>=0" → its positive part). */
  maps: { condition: string; style: string }[]
}

/** The number formats of content.xml and styles.xml, by name. */
function odsNumberStyles(docs: Document[]): Map<string, OdsNumberStyle> {
  const styles = new Map<string, OdsNumberStyle>()
  for (const doc of docs)
    for (const tag of ['number:number-style', 'number:percentage-style', 'number:currency-style'])
      for (const element of doc.getElementsByTagName(tag)) {
        const style: OdsNumberStyle = {
          decimals: 0,
          minDecimals: 0,
          grouping: false,
          before: '',
          after: '',
          ownMinus: false,
          maps: [],
        }
        let seenNumber = false
        for (const child of element.children) {
          if (child.tagName === 'number:number') {
            seenNumber = true
            style.decimals = Number(child.getAttribute('number:decimal-places') ?? 0)
            style.minDecimals = Number(
              child.getAttribute('number:min-decimal-places') ?? style.decimals,
            )
            style.grouping = child.getAttribute('number:grouping') === 'true'
          } else if (
            child.tagName === 'number:text' ||
            child.tagName === 'number:currency-symbol'
          ) {
            const text = child.textContent ?? ''
            if (!seenNumber && text.trim() === '-') style.ownMinus = true
            else if (seenNumber) style.after += text
            else style.before += text
          } else if (child.tagName === 'style:text-properties') {
            const color = child.getAttribute('fo:color')
            if (color && /^#[0-9a-f]{6}$/i.test(color)) style.color = color.toLowerCase()
          } else if (child.tagName === 'style:map') {
            style.maps.push({
              condition: child.getAttribute('style:condition') ?? '',
              style: child.getAttribute('style:apply-style-name') ?? '',
            })
          }
        }
        if (seenNumber) styles.set(element.getAttribute('style:name') ?? '', style)
      }
  return styles
}

/** Whether "value()>=0" (and the other comparisons ODF writes) holds for `value`. */
function holds(condition: string, value: number): boolean {
  const match = /^value\(\)\s*(>=|<=|!=|<>|=|>|<)\s*(-?[\d.]+)$/.exec(condition.replace(/\s+/g, ''))
  if (!match) return false
  const limit = Number(match[2])
  switch (match[1]) {
    case '>=':
      return value >= limit
    case '<=':
      return value <= limit
    case '>':
      return value > limit
    case '<':
      return value < limit
    case '=':
      return value === limit
    default:
      return value !== limit
  }
}

/** A number cell as its format shows it, in `locale` (null: no format of ours, keep the file's text). */
function odsNumber(
  value: number,
  percentage: boolean,
  styleName: string | undefined,
  styles: Map<string, OdsNumberStyle>,
  locale: string,
): { text: string; color?: string } | null {
  let style = styleName ? styles.get(styleName) : undefined
  for (let hops = 0; style && hops < 3; hops++) {
    const next = style.maps.find((map) => holds(map.condition, value))
    if (!next || !styles.has(next.style)) break
    style = styles.get(next.style)
  }
  if (!style) return null
  const shown = (percentage ? value * 100 : value) * (style.ownMinus && value < 0 ? -1 : 1)
  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: Math.min(style.minDecimals, style.decimals),
    maximumFractionDigits: style.decimals,
    useGrouping: style.grouping,
  }).format(shown)
  return {
    text: `${style.ownMinus && value < 0 ? '-' : ''}${style.before}${number}${style.after}`,
    color: style.color,
  }
}

/** An ODF date ("2026-12-15" or "2026-12-15T13:30:00") in `locale`. */
function odsDate(value: string, locale: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value)
  if (!match) return null
  const [, y, mo, d, h, mi, se] = match
  const at = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h ?? 0),
    Number(mi ?? 0),
    Number(se ?? 0),
  )
  const timed = h !== undefined && !(h === '00' && mi === '00' && (se ?? '00') === '00')
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(timed ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(at)
}

/**
 * An OpenDocument spreadsheet's tables (ODS: `content.xml`, its formats also in `styles.xml`), as the
 * values saved in it: numbers by their formats (decimals, grouping, currency, percent, a negative
 * part in red) and dates in `locale`, a number without a format as the file shows it; and how the
 * cells look: bold, italic, underlined, colours, alignment, merged cells, column widths.
 */
export async function readOds(bytes: Uint8Array, locale = 'en-GB'): Promise<Sheet[]> {
  const { unzipSync } = await import('fflate')
  const files = unzipSync(bytes, {
    filter: (file) => file.name === 'content.xml' || file.name === 'styles.xml',
  })
  const content = files['content.xml']
  if (!content) throw new Error('Not a spreadsheet')
  const doc = parse(content)
  const styles = odsStyles(doc)
  const numberStyles = odsNumberStyles(
    files['styles.xml'] ? [parse(files['styles.xml']), doc] : [doc],
  )
  const sheets: Sheet[] = []
  for (const table of doc.getElementsByTagName('table:table')) {
    const rows: string[][] = []
    const looks: (CellLook | undefined)[][] = []
    const merges: Merge[] = []
    const widths: (number | undefined)[] = []
    let anyLook = false
    let cut = false
    let column = 0
    for (const col of table.getElementsByTagName('table:table-column')) {
      const repeat = Math.min(
        Number(col.getAttribute('table:number-columns-repeated') ?? 1),
        MAX_COLS,
      )
      const width = styles.columns.get(col.getAttribute('table:style-name') ?? '')
      for (let i = 0; i < repeat && column < MAX_COLS; i++, column++) widths[column] = width
    }
    for (const rowElement of table.getElementsByTagName('table:table-row')) {
      const row: string[] = []
      const rowLooks: (CellLook | undefined)[] = []
      for (const cell of rowElement.children) {
        if (cell.tagName !== 'table:table-cell' && cell.tagName !== 'table:covered-table-cell')
          continue
        const type = cell.getAttribute('office:value-type')
        const shown = [...cell.getElementsByTagName('text:p')]
          .map((p) => p.textContent ?? '')
          .join('\n')
        const date =
          type === 'date' ? odsDate(cell.getAttribute('office:date-value') ?? '', locale) : null
        const styleName = cell.getAttribute('table:style-name') ?? ''
        const value = Number(cell.getAttribute('office:value'))
        // Numbers by their format in the student's locale (#193); else the file's own text.
        const number =
          (type === 'float' || type === 'percentage' || type === 'currency') &&
          cell.hasAttribute('office:value') &&
          Number.isFinite(value)
            ? odsNumber(
                value,
                type === 'percentage',
                styles.data.get(styleName),
                numberStyles,
                locale,
              )
            : null
        const text = date ?? number?.text ?? shown
        const numeric =
          type === 'float' ||
          type === 'percentage' ||
          type === 'currency' ||
          type === 'date' ||
          type === 'time'
        const own = styles.cells.get(styleName)
        const look =
          own || numeric
            ? {
                ...own,
                ...(numeric ? { numeric: true } : {}),
                ...(number?.color ? { color: number.color } : {}),
              }
            : undefined
        const spanCols = Number(cell.getAttribute('table:number-columns-spanned') ?? 1)
        const spanRows = Number(cell.getAttribute('table:number-rows-spanned') ?? 1)
        if ((spanCols > 1 || spanRows > 1) && rows.length < MAX_ROWS && row.length < MAX_COLS)
          merges.push({ row: rows.length, col: row.length, rows: spanRows, cols: spanCols })
        const repeat = Math.min(
          Number(cell.getAttribute('table:number-columns-repeated') ?? 1),
          MAX_COLS,
        )
        for (let i = 0; i < repeat && row.length < MAX_COLS; i++) {
          if (look) {
            rowLooks[row.length] = look
            anyLook = true
          }
          row.push(text)
        }
      }
      // Trailing empty cells (ODS repeats them to the sheet's edge) aren't shown.
      while (row.length && row[row.length - 1] === '' && !rowLooks[row.length - 1]?.fill) row.pop()
      rowLooks.length = Math.min(rowLooks.length, row.length)
      const repeat = Math.min(
        Number(rowElement.getAttribute('table:number-rows-repeated') ?? 1),
        MAX_ROWS,
      )
      for (let i = 0; i < repeat; i++) {
        if (rows.length >= MAX_ROWS) {
          cut = true
          break
        }
        rows.push(row)
        looks.push(rowLooks)
      }
    }
    while (rows.length && rows[rows.length - 1].length === 0) {
      rows.pop()
      looks.pop()
    }
    sheets.push({
      name: table.getAttribute('table:name') ?? `Sheet ${sheets.length + 1}`,
      rows,
      cut,
      ...(anyLook ? { looks } : {}),
      ...(merges.length ? { merges } : {}),
      ...(widths.some((w) => w !== undefined) ? { widths: widths.slice(0, MAX_COLS) } : {}),
    })
  }
  return sheets
}
