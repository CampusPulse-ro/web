import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../../components/Segmented'
import { localeOf } from '../../i18n/format'
import { drawnColors, type CellLook } from './sheetLooks'
import { MAX_COLS, MAX_ROWS, parseCsv, readOds, readXlsx, type Sheet } from './sheets'
import { useDecodedText } from './text'
import { TextView } from './TextView'
import { useCssZoom } from '../zoom'

/** `A`, `B`, … `AA`: a column's letters. */
function letters(index: number): string {
  let n = index + 1
  let out = ''
  while (n > 0) {
    const rest = (n - 1) % 26
    out = String.fromCharCode(65 + rest) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

/**
 * A cell drawn as the file has it (#193): bold, italic, underlined, its colours (kept readable on
 * the dark view: `drawnColors`), its alignment (numbers and dates to the right, as spreadsheets
 * do), and its column's width (wider text is cut, as in the spreadsheet).
 */
function cellStyle(
  look: CellLook | undefined,
  width: number | undefined,
  merged: boolean,
): CSSProperties | undefined {
  const style: CSSProperties = {}
  if (merged) style.maxWidth = 'none'
  else if (width) Object.assign(style, { width, minWidth: width, maxWidth: width })
  if (look) {
    Object.assign(style, drawnColors(look))
    if (look.bold) style.fontWeight = 700
    if (look.italic) style.fontStyle = 'italic'
    if (look.underline) style.textDecoration = 'underline'
    const align = look.align ?? (look.numeric ? 'right' : undefined)
    if (align) style.textAlign = align
  }
  return Object.keys(style).length ? style : undefined
}

/** Cells drawn: a browser takes seconds over many more, and our page waits. */
const MOST_CELLS = 20_000
/** Cells drawn at a time, so that the page answers in between. All of them are drawn soon: the browser's
 * own search finds only what is there. */
const CELLS_AT_ONCE = 2_000

/** What a sheet looks like as a table: how much of it is drawn, and which cells its merges join. */
function layout(sheet: Sheet) {
  const merges = sheet.merges ?? []
  const columns = Math.max(
    0,
    ...sheet.rows.map((row) => row.length),
    ...merges
      .filter((m) => m.row < sheet.rows.length)
      .map((m) => Math.min(m.col + m.cols, MAX_COLS)),
  )
  // The wider the sheet, the fewer of its rows.
  const rows = Math.min(sheet.rows.length, Math.floor(MOST_CELLS / Math.max(1, columns)))
  // A merge's top-left cell spans it; the cells it covers aren't drawn.
  const spans = new Map<string, { rowSpan: number; colSpan: number }>()
  const covered = new Set<string>()
  // Merges that a spreadsheet makes never overlap: together no more cells than the sheet has.
  let room = rows * columns
  for (const m of merges) {
    const rowSpan = Math.min(m.rows, rows - m.row)
    const colSpan = Math.min(m.cols, columns - m.col)
    if (rowSpan < 1 || colSpan < 1 || covered.has(`${m.row},${m.col}`)) continue
    room -= rowSpan * colSpan
    if (room < 0) break
    spans.set(`${m.row},${m.col}`, { rowSpan, colSpan })
    for (let r = m.row; r < m.row + rowSpan; r++)
      for (let c = m.col; c < m.col + colSpan; c++)
        if (r !== m.row || c !== m.col) covered.add(`${r},${c}`)
  }
  return { columns, rows, spans, covered }
}

/** Some of a sheet's rows, drawn once: more of them, or another zoom, doesn't draw these again. */
const Rows = memo(function Rows({
  sheet,
  laidOut: { columns, spans, covered },
  from,
  to,
}: {
  sheet: Sheet
  laidOut: ReturnType<typeof layout>
  from: number
  to: number
}) {
  return sheet.rows.slice(from, to).map((row, i) => {
    const r = from + i
    return (
      <tr key={r}>
        <th scope="row">{r + 1}</th>
        {Array.from({ length: columns }, (_, c) => {
          if (covered.has(`${r},${c}`)) return null
          const span = spans.get(`${r},${c}`)
          return (
            <td
              key={c}
              rowSpan={span && span.rowSpan > 1 ? span.rowSpan : undefined}
              colSpan={span && span.colSpan > 1 ? span.colSpan : undefined}
              style={cellStyle(sheet.looks?.[r]?.[c], sheet.widths?.[c], !!span)}
            >
              {row[c] ?? ''}
            </td>
          )
        })}
      </tr>
    )
  })
})

/**
 * One sheet as a real table: column letters and row numbers as headers, merged cells as one cell,
 * the file's column widths and cell looks. Its rows come a few at a time.
 */
function SheetTable({ sheet, label }: { sheet: Sheet; label: string }) {
  const { t } = useTranslation()
  const zoom = useCssZoom()
  const laidOut = useMemo(() => layout(sheet), [sheet])
  const { columns, rows } = laidOut
  const step = Math.max(1, Math.ceil(CELLS_AT_ONCE / Math.max(1, columns)))
  const parts = Math.ceil(rows / step)
  const [drawn, setDrawn] = useState(1)
  useEffect(() => {
    if (drawn >= parts) return
    // A turn of its own for each: what the student does meanwhile, and showing the last ones, come first.
    const next = window.setTimeout(() => setDrawn((n) => n + 1))
    return () => window.clearTimeout(next)
  }, [drawn, parts])
  return (
    <div className="min-h-0 flex-1 overflow-auto" tabIndex={0}>
      <table className="cp-table" aria-label={label} aria-rowcount={rows} style={{ zoom }}>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{t('file.row')}</span>
            </th>
            {Array.from({ length: columns }, (_, i) => (
              <th key={i} scope="col">
                {letters(i)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.min(drawn, parts) }, (_, part) => (
            <Rows
              key={part}
              sheet={sheet}
              laidOut={laidOut}
              from={part * step}
              to={Math.min(rows, (part + 1) * step)}
            />
          ))}
        </tbody>
      </table>
      {drawn >= parts && (sheet.cut || rows < sheet.rows.length) && (
        <p className="m-0 p-3 text-body-s text-on-surface-variant">
          {t('file.sheetCut', {
            rows: rows < sheet.rows.length ? rows : MAX_ROWS,
            columns: MAX_COLS,
          })}
        </p>
      )}
    </div>
  )
}

/**
 * Reads a workbook, numbers and dates in `locale`; the XLS reader loads only when an XLS file is
 * opened.
 */
function readBook(
  bytes: Uint8Array,
  format: 'xlsx' | 'xls' | 'ods',
  locale: string,
): Promise<Sheet[]> {
  if (format === 'xlsx') return readXlsx(bytes, locale)
  if (format === 'ods') return readOds(bytes, locale)
  return import('./xls').then(({ readXls }) => readXls(bytes, locale))
}

/**
 * A spreadsheet in the browser (`courses-ux/04` §4.1; a PDF of one reads badly): CSV and TSV
 * (with Source), Excel (XLSX, and XLS from Excel 97–2003) and OpenDocument (ODS), one tab per
 * sheet. `onFailed`: the workbook couldn't be read (an older Excel, a protected one, one too big for a
 * tab).
 */
export function SheetView({
  blob,
  name,
  format,
  onFailed,
}: {
  blob: Blob
  name: string
  format: 'csv' | 'xlsx' | 'xls' | 'ods'
  onFailed: () => void
}) {
  const { t, i18n } = useTranslation()
  // Numbers and dates as the student reads them: the app's language (#193).
  const locale = localeOf(i18n.language)
  const { decoded } = useDecodedText(blob)
  const [book, setBook] = useState<Sheet[] | 'failed' | null>(null)
  const [index, setIndex] = useState('0')
  const [source, setSource] = useState<'table' | 'source'>('table')
  const csv = useMemo(
    () => (format === 'csv' && decoded ? parseCsv(decoded.text) : null),
    [format, decoded],
  )

  useEffect(() => {
    if (format === 'csv') return
    let cancelled = false
    void blob
      .arrayBuffer()
      .then((buffer) => readBook(new Uint8Array(buffer), format, locale))
      .then((sheets) => {
        if (!cancelled) setBook(sheets.length ? sheets : 'failed')
      })
      .catch(() => {
        if (!cancelled) setBook('failed')
      })
    return () => {
      cancelled = true
    }
  }, [blob, format, locale])

  // The latest callback, for the effect below (a parent's new function doesn't re-run it).
  const failed = useRef(onFailed)
  useEffect(() => {
    failed.current = onFailed
  })
  useEffect(() => {
    if (book === 'failed') failed.current()
  }, [book])

  if (format === 'csv') {
    if (!csv) return null
    return (
      <div className="flex h-full flex-col">
        <div className="flex-none border-b border-outline-variant p-2">
          <Segmented
            small
            label={t('file.show')}
            value={source}
            onChange={setSource}
            options={[
              { value: 'table', label: t('file.table') },
              { value: 'source', label: t('file.source') },
            ]}
          />
        </div>
        {source === 'source' ? (
          <div className="min-h-0 flex-1">
            <TextView blob={blob} name={name} />
          </div>
        ) : (
          <SheetTable sheet={csv} label={name} />
        )}
      </div>
    )
  }
  if (!book || book === 'failed') return null
  const shown = book[Number(index)] ?? book[0]
  return (
    <div className="flex h-full flex-col">
      {book.length > 1 && (
        <div className="flex-none overflow-x-auto border-b border-outline-variant p-2">
          <Segmented
            small
            label={t('file.sheets')}
            value={index}
            onChange={setIndex}
            options={book.map((sheet, i) => ({ value: String(i), label: sheet.name }))}
          />
        </div>
      )}
      <SheetTable key={index} sheet={shown} label={`${name}, ${shown.name}`} />
    </div>
  )
}
