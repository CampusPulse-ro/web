import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../../components/Segmented'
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

/** One sheet as a real table: column letters and row numbers as headers. */
function SheetTable({ sheet, label }: { sheet: Sheet; label: string }) {
  const { t } = useTranslation()
  const zoom = useCssZoom()
  const columns = Math.max(0, ...sheet.rows.map((row) => row.length))
  return (
    <div className="min-h-0 flex-1 overflow-auto" tabIndex={0}>
      <table
        className="cp-table"
        aria-label={label}
        aria-rowcount={sheet.rows.length}
        style={{ zoom }}
      >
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
          {sheet.rows.map((row, r) => (
            <tr key={r}>
              <th scope="row">{r + 1}</th>
              {Array.from({ length: columns }, (_, c) => (
                <td key={c}>{row[c] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {sheet.cut && (
        <p className="m-0 p-3 text-body-s text-on-surface-variant">
          {t('file.sheetCut', { rows: MAX_ROWS, columns: MAX_COLS })}
        </p>
      )}
    </div>
  )
}

/** Reads a workbook; the XLS reader loads only when an XLS file is opened. */
function readBook(bytes: Uint8Array, format: 'xlsx' | 'xls' | 'ods'): Promise<Sheet[]> {
  if (format === 'xlsx') return readXlsx(bytes)
  if (format === 'ods') return readOds(bytes)
  return import('./xls').then(({ readXls }) => readXls(bytes))
}

/**
 * A spreadsheet in the browser (`courses-ux/04` §4.1; a PDF of one reads badly): CSV and TSV
 * (with Source), Excel (XLSX, and XLS from Excel 97–2003) and OpenDocument (ODS), one tab per
 * sheet. `onFailed`: the workbook couldn't be read (an older Excel, a protected one); without it,
 * the view says so itself.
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
  onFailed?: () => void
}) {
  const { t } = useTranslation()
  const { decoded } = useDecodedText(blob)
  const [book, setBook] = useState<Sheet[] | 'failed' | null>(null)
  const [index, setIndex] = useState('0')
  const [source, setSource] = useState<'table' | 'source'>('table')

  useEffect(() => {
    if (format === 'csv') return
    let cancelled = false
    void blob
      .arrayBuffer()
      .then((buffer) => readBook(new Uint8Array(buffer), format))
      .then((sheets) => {
        if (!cancelled) setBook(sheets.length ? sheets : 'failed')
      })
      .catch(() => {
        if (!cancelled) setBook('failed')
      })
    return () => {
      cancelled = true
    }
  }, [blob, format])

  // The latest callback, for the effect below (a parent's new function doesn't re-run it).
  const failed = useRef(onFailed)
  useEffect(() => {
    failed.current = onFailed
  })
  useEffect(() => {
    if (book === 'failed') failed.current?.()
  }, [book])

  if (format === 'csv') {
    if (!decoded) return null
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
          <SheetTable sheet={parseCsv(decoded.text)} label={name} />
        )}
      </div>
    )
  }
  if (book === 'failed')
    return onFailed ? null : <p className="m-0 p-6 text-body-l">{t('file.unreadable')}</p>
  if (!book) return null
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
      <SheetTable sheet={shown} label={`${name}, ${shown.name}`} />
    </div>
  )
}
