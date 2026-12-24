import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../../components/Segmented'
import { withLinksOutside } from './linksOutside'
import { useDecodedText } from './text'
import { TextView } from './TextView'

/**
 * An HTML file (a resource, not a Page) in a sandboxed frame: no scripts, no forms, nothing that
 * reaches the app; on white, as a web page expects. Source shows its text.
 */
export function HtmlFileView({ blob, name }: { blob: Blob; name: string }) {
  const { t } = useTranslation()
  const [view, setView] = useState<'rendered' | 'source'>('rendered')
  const { decoded } = useDecodedText(blob)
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
        // Not before its text is there: given an empty page first, Chrome often stayed on that.
        decoded && (
          <iframe
            title={name}
            // A followed link's tab is a page like any other; the file itself runs and sends nothing.
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            srcDoc={withLinksOutside(decoded.text)}
            className="min-h-0 w-full flex-1 border-0"
            // A web page expects white paper (the theme has no white token).
            style={{ background: '#fff' }}
          />
        )
      )}
    </div>
  )
}
