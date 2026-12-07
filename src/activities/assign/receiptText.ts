import { useTranslation } from 'react-i18next'
import { useSnackbar } from '../../components/snackbarContext'
import { useBytes } from '../../i18n/bytes'
import { useDateTimeFormat } from '../../i18n/format'
import { dateTimeOptions } from '../dates'
import type { Receipt } from './send'

/**
 * Copy receipt: plain text with the assignment, course, when, and each file with its size and,
 * where this device sent it, its SHA-256 (proof of what went).
 */
export function useCopyReceipt() {
  const { t } = useTranslation()
  const bytes = useBytes()
  const format = useDateTimeFormat()
  const snack = useSnackbar()
  return (receipt: Receipt, assignment: string, course: string) => {
    const when = format.custom(receipt.at, dateTimeOptions)
    const lines = [
      t('assign.receiptText.title', { assignment, course }),
      t(`assign.receiptText.${receipt.kind}`, { when }),
      ...receipt.files.map((file) => {
        const hash = receipt.sent.find((sent) => sent.name === file.name)?.sha256
        return hash
          ? t('assign.receiptText.fileHash', { name: file.name, size: bytes(file.bytes), hash })
          : t('assign.receiptText.file', { name: file.name, size: bytes(file.bytes) })
      }),
      ...(receipt.words !== null ? [t('assign.receiptText.text', { count: receipt.words })] : []),
    ]
    void navigator.clipboard
      ?.writeText(lines.join('\n'))
      .then(() => snack(t('assign.receiptCopied')))
      .catch(() => snack(t('panel.linkNotCopied')))
  }
}
