import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../../components/Segmented'
import { useDecodedText } from './text'
import { TextView } from './TextView'
import { useCssZoom } from '../zoom'

/**
 * A Markdown file rendered (sanitised: a teacher's file may carry any HTML), or its source. Links
 * open in a new tab.
 */
export function MarkdownView({ blob, name }: { blob: Blob; name: string }) {
  const { t } = useTranslation()
  const [view, setView] = useState<'rendered' | 'source'>('rendered')
  const zoom = useCssZoom()
  const { decoded } = useDecodedText(blob)
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    if (!decoded) return
    let cancelled = false
    void Promise.all([import('marked'), import('dompurify')]).then(([{ marked }, purify]) => {
      const raw = marked.parse(decoded.text, { async: false })
      const clean = purify.default.sanitize(raw, { USE_PROFILES: { html: true } })
      if (!cancelled) setHtml(clean)
    })
    return () => {
      cancelled = true
    }
  }, [decoded])
  return (
    <div className="flex h-full flex-col">
      <div className="flex-none border-b border-outline-variant p-2">
        <Segmented
          small
          label={t('file.show')}
          value={view}
          onChange={setView}
          options={[
            { value: 'rendered', label: t('file.rendered') },
            { value: 'source', label: t('file.source') },
          ]}
        />
      </div>
      {view === 'source' ? (
        <div className="min-h-0 flex-1">
          <TextView blob={blob} name={name} />
        </div>
      ) : (
        <div
          className="min-h-0 flex-1 overflow-auto p-5 text-body-l"
          tabIndex={0}
          onClick={(event) => {
            const link = (event.target as Element).closest('a')
            const href = link?.getAttribute('href') ?? ''
            if (!link) return
            event.preventDefault()
            if (/^(https?:|mailto:)/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer')
          }}
        >
          {/* Sanitised by DOMPurify above. */}
          <div
            className="cp-html"
            style={{ zoom }}
            dangerouslySetInnerHTML={{ __html: html ?? '' }}
          />
        </div>
      )}
    </div>
  )
}
