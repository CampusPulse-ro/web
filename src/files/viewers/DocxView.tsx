import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { stepZoom, useViewerZoom } from '../zoom'

/**
 * A Word document's quick view, drawn in the browser (`docx-preview`): close to the layout, not
 * exact; the exact one comes with CampusPulse's converter. Its styles stay inside the view. The
 * pages fill the canvas's width, kept as it changes size, until the student zooms (#179).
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
  /** null: fitted to the width; else the zoom the student chose. */
  const [chosen, setChosen] = useState<number | null>(null)
  const shown = useRef(1)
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
  // The pages are drawn at their real size (A4: 21 cm); CSS zoom fits them, or sizes them.
  useEffect(() => {
    const target = body.current
    if (!target || state !== 'ready') return
    const wrapper = target.querySelector<HTMLElement>('.docx-wrapper')
    if (!wrapper) return
    wrapper.style.zoom = ''
    // A page with its size set (Word's usual 21 cm) is fitted; one without flows to the width.
    const pages = [...wrapper.querySelectorAll<HTMLElement>('section.docx')]
    const sized = pages.some((page) => page.style.width)
    const natural = Math.max(1, ...pages.map((page) => page.offsetWidth))
    const apply = () => {
      const fitted = sized ? Math.min(3, Math.max(0.25, (target.clientWidth - 16) / natural)) : 1
      shown.current = chosen ?? fitted
      wrapper.style.zoom = String(shown.current)
    }
    apply()
    if (chosen !== null) return
    const observer = new ResizeObserver(apply)
    observer.observe(target)
    return () => observer.disconnect()
  }, [state, chosen])
  useViewerZoom(
    {
      zoomIn: () => setChosen(stepZoom(shown.current, 1)),
      zoomOut: () => setChosen(stepZoom(shown.current, -1)),
      reset: () => setChosen(null),
    },
    state === 'ready',
  )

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
