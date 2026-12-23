import { m } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { focusArrival } from '../../components/arrival'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { DrawnCheck } from '../../components/DrawnCheck'
import { Icon } from '../../components/Icon'
import { springs } from '../../design/motion'
import { useBytes } from '../../i18n/bytes'
import { useDateTimeFormat } from '../../i18n/format'
import { dateTimeOptions } from '../dates'
import { FILE_ICON, kindOfFile } from './files'
import { useCopyReceipt } from './receiptText'
import type { Receipt as ReceiptData } from './send'

/**
 * The receipt (spec 05 §5.8), from Campus Virtual's re-read, not from what was sent: when, what
 * it has (names and sizes), until when it can change, and Copy receipt (plain text with each sent
 * file's SHA-256, proof of what went). If the re-read differs from what was sent, it says so.
 */
export function Receipt({
  receipt,
  assignment,
  course,
  changes,
  onChange,
}: {
  receipt: ReceiptData
  assignment: string
  course: string
  /** Until when it can still be changed, if it can. */
  /** Until when it can be changed, in words. */
  changes: string | null
  onChange: (() => void) | null
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const format = useDateTimeFormat()
  const when = format.custom(receipt.at, dateTimeOptions)

  const copy = useCopyReceipt()
  // It takes the steps' place, and the focus they had.
  const said = useRef<HTMLParagraphElement>(null)
  useEffect(() => focusArrival(() => said.current), [])

  return (
    <m.div
      className="flex items-start gap-3"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.spatialFast}
    >
      <DrawnCheck />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p ref={said} tabIndex={-1} className="m-0 text-title-m outline-none" role="status">
          {t(`assign.receipt.${receipt.kind}`, { when })}
        </p>
        {!receipt.matches && (
          <Banner tone="error" role="alert">
            {t('assign.mismatch')}
          </Banner>
        )}
        {receipt.files.length > 0 && (
          <>
            <p className="m-0 text-body-m text-on-surface-variant">
              {t('assign.receipt.has', { count: receipt.files.length })}
            </p>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {receipt.files.map((file) => (
                <li
                  key={file.name}
                  className="flex items-center gap-3 rounded-md bg-surface-container-high px-3 py-2"
                >
                  <Icon
                    name={FILE_ICON[kindOfFile(file.name)]}
                    size={20}
                    className="text-on-surface-variant"
                  />
                  <span className="min-w-0 flex-1 truncate text-body-m">{file.name}</span>
                  <span className="text-body-s text-on-surface-variant tabular-nums">
                    {bytes(file.bytes)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {receipt.words !== null && (
          <p className="m-0 text-body-m">{t('assign.textWords', { count: receipt.words })}</p>
        )}
        {changes && <p className="m-0 text-body-m text-on-surface-variant">{changes}</p>}
        <div className="flex flex-wrap gap-2">
          {onChange && (
            <Button variant="tonal" icon="edit" onClick={onChange}>
              {t('assign.changeFiles')}
            </Button>
          )}
          <Button
            variant="text"
            icon="contentCopy"
            onClick={() => copy(receipt, assignment, course)}
          >
            {t('assign.copyReceipt')}
          </Button>
        </div>
      </div>
    </m.div>
  )
}
