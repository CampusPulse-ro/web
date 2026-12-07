/** A sheet as text cells, rows of columns. */
export interface Sheet {
  name: string
  rows: string[][]
  /** It had more rows or columns than are shown. */
  cut: boolean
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

/**
 * An Excel workbook's sheets (XLSX: a zip of XML), as the values last saved in it (no formulas
 * are worked out, no number formats applied).
 */
export async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const { unzipSync } = await import('fflate')
  const files = unzipSync(bytes, {
    filter: (file) =>
      (file.name.startsWith('xl/') && file.name.endsWith('.xml')) || file.name.endsWith('.rels'),
  })
  const workbook = files['xl/workbook.xml']
  if (!workbook) throw new Error('Not a workbook')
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
  const sheets: Sheet[] = []
  for (const sheet of parse(workbook).getElementsByTagName('sheet')) {
    const id = sheet.getAttribute('r:id') ?? ''
    const target = (targets.get(id) ?? '').replace(/^\/?xl\//, '').replace(/^\//, '')
    const xml = files[`xl/${target}`]
    if (!xml) continue
    const rows: string[][] = []
    let cut = false
    for (const rowElement of parse(xml).getElementsByTagName('row')) {
      const index = Number(rowElement.getAttribute('r') ?? rows.length + 1) - 1
      if (index >= MAX_ROWS) {
        cut = true
        break
      }
      while (rows.length < index) rows.push([])
      const row: string[] = []
      for (const cell of rowElement.getElementsByTagName('c')) {
        const column = columnOf(cell.getAttribute('r') ?? '')
        if (column >= MAX_COLS) {
          cut = true
          continue
        }
        const type = cell.getAttribute('t')
        const value = cell.getElementsByTagName('v')[0]?.textContent ?? ''
        const text =
          type === 's'
            ? (shared[Number(value)] ?? '')
            : type === 'inlineStr'
              ? textOf(cell)
              : type === 'b'
                ? value === '1'
                  ? 'TRUE'
                  : 'FALSE'
                : value
        while (row.length < column) row.push('')
        row[column >= 0 ? column : row.length] = text
      }
      rows.push(row)
    }
    sheets.push({ name: sheet.getAttribute('name') ?? `Sheet ${sheets.length + 1}`, rows, cut })
  }
  return sheets
}

/** An OpenDocument spreadsheet's tables (ODS: `content.xml`), as the values saved in it. */
export async function readOds(bytes: Uint8Array): Promise<Sheet[]> {
  const { unzipSync } = await import('fflate')
  const content = unzipSync(bytes, { filter: (file) => file.name === 'content.xml' })['content.xml']
  if (!content) throw new Error('Not a spreadsheet')
  const doc = parse(content)
  const sheets: Sheet[] = []
  for (const table of doc.getElementsByTagName('table:table')) {
    const rows: string[][] = []
    let cut = false
    for (const rowElement of table.getElementsByTagName('table:table-row')) {
      const row: string[] = []
      for (const cell of rowElement.children) {
        if (cell.tagName !== 'table:table-cell' && cell.tagName !== 'table:covered-table-cell')
          continue
        const text = [...cell.getElementsByTagName('text:p')]
          .map((p) => p.textContent ?? '')
          .join('\n')
        const repeat = Math.min(
          Number(cell.getAttribute('table:number-columns-repeated') ?? 1),
          MAX_COLS,
        )
        for (let i = 0; i < repeat && row.length < MAX_COLS; i++) row.push(text)
      }
      // Trailing empty cells (ODS repeats them to the sheet's edge) aren't shown.
      while (row.length && row[row.length - 1] === '') row.pop()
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
      }
    }
    while (rows.length && rows[rows.length - 1].length === 0) rows.pop()
    sheets.push({
      name: table.getAttribute('table:name') ?? `Sheet ${sheets.length + 1}`,
      rows,
      cut,
    })
  }
  return sheets
}
