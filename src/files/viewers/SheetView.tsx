import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../../components/Segmented'
import { MAX_COLS, MAX_ROWS, parseCsv, readOds, readXlsx, type Sheet } from './sheets'
import { useDecodedText } from './text'
import { TextView } from './TextView'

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
  const columns = Math.max(0, ...sheet.rows.map((row) => row.length))
  return (
    <div className="min-h-0 flex-1 overflow-auto" tabIndex={0}>
      <table className="cp-table" aria-label={label} aria-rowcount={sheet.rows.length}>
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

/**
 * A spreadsheet in the browser (`courses-ux/04` §4.1; a PDF of one reads badly): CSV and TSV
 * (with Source), Excel (XLSX) and OpenDocument (ODS), one tab per sheet.
 */
export function SheetView({
  blob,
  name,
  format,
}: {
  blob: Blob
  name: string
  format: 'csv' | 'xlsx' | 'ods'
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
      .then((buffer) =>
        format === 'xlsx' ? readXlsx(new Uint8Array(buffer)) : readOds(new Uint8Array(buffer)),
      )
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
  if (book === 'failed') return <p className="m-0 p-6 text-body-l">{t('file.unreadable')}</p>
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
