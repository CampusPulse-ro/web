import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingIndicator } from '../../components/Shape'
import { shapeOf } from './pageShape'

/**
 * A blank page where a PDF's first one will be, as wide as pdf.js makes it (its 40 px of room, and
 * the scroll bar's), so that nothing changes colour or place when it is drawn (#210). The loading
 * indicator comes on it only once the wait is noticeable.
 */
export function PagePlaceholder({
  fileId,
  slides = false,
  progress = null,
}: {
  fileId: string
  slides?: boolean
  /** How much of the file is here (0 to 1), when that is known. */
  progress?: number | null
}) {
  const { t } = useTranslation()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 600)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div
      role="status"
      aria-label={t('file.loading')}
      className="cp-pdf absolute inset-0 overflow-x-hidden overflow-y-scroll bg-surface-container-lowest"
    >
      <div
        className="mx-auto grid place-items-center"
        style={{
          width: 'calc(100% - 40px)',
          // Paper: its own colours, not the theme's.
          background: '#fff',
          color: '#5b5e66',
          aspectRatio: shapeOf(fileId, slides),
        }}
      >
        {slow && (
          <div className="flex flex-col items-center gap-2">
            <LoadingIndicator />
            {progress !== null && (
              <span className="text-label-m tabular-nums">{`${Math.round(progress * 100)} %`}</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
