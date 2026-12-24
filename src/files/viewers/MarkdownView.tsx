import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../../components/Segmented'
import { useDecodedText } from './text'
import { TextView } from './TextView'
import { useCssZoom } from '../zoom'
import { OtherHtml } from '../../activities/OtherHtml'

/**
 * A Markdown file rendered (`OtherHtml`: it may carry any HTML), or its source.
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
    void import('marked').then(({ marked }) => {
      if (!cancelled) setHtml(marked.parse(decoded.text, { async: false }))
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
        <div className="min-h-0 flex-1 overflow-auto p-5 text-body-l" tabIndex={0}>
          <OtherHtml html={html ?? ''} style={{ zoom }} />
        </div>
      )}
    </div>
  )
}
