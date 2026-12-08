import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'

/**
 * A Word document's quick view, drawn in the browser (`docx-preview`): close to the layout, not
 * exact; the exact one comes with CampusPulse's converter. Its styles stay inside the view.
 * `note` replaces the line above it (the converter's progress); `onScroll`: the student scrolled.
 */
export function DocxView({
  blob,
  note,
  onScroll,
}: {
  blob: Blob
  note?: ReactNode
  onScroll?: () => void
}) {
  const { t } = useTranslation()
  const body = useRef<HTMLDivElement>(null)
  const styles = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    let cancelled = false
    const target = body.current
    const style = styles.current
    if (!target || !style) return
    void import('docx-preview')
      .then(({ renderAsync }) =>
        renderAsync(blob, target, style, {
          className: 'docx',
          inWrapper: true,
          ignoreLastRenderedPageBreak: true,
          experimental: false,
          useBase64URL: true,
        }),
      )
      .then(() => {
        if (!cancelled) setState('ready')
      })
      .catch(() => {
        if (!cancelled) setState('failed')
      })
    return () => {
      cancelled = true
      target.replaceChildren()
      style.replaceChildren()
    }
  }, [blob])
  return (
    <div className="flex h-full flex-col">
      {note ?? (
        <p className="m-0 flex flex-none items-center gap-2 border-b border-outline-variant px-4 py-2 text-body-s text-on-surface-variant">
          <Icon name="info" size={16} />
          {t('file.quickView')}
        </p>
      )}
      {state === 'failed' && <p className="m-0 p-6 text-body-l">{t('file.unreadable')}</p>}
      <div ref={styles} />
      <div
        ref={body}
        className="cp-docx min-h-0 flex-1 overflow-auto"
        tabIndex={0}
        onScroll={onScroll}
      />
    </div>
  )
}
