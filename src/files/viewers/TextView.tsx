import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../../components/IconButton'
import { MenuButton } from '../../components/Menu'
import { useSnackbar } from '../../components/snackbarContext'
import { highlight, languageOf } from './highlight'
import { ENCODINGS, useDecodedText } from './text'
import { useCssZoom } from '../zoom'

/** Past this size, no highlighting (it would freeze the page). */
const HIGHLIGHT_MAX = 2 * 1024 * 1024

/**
 * A text or code file (`courses-ux/04` §4.1): highlighted by its language (loaded on demand),
 * line numbers, Wrap lines, Copy all, and the encoding it was read in, with a menu to change it.
 */
export function TextView({ blob, name }: { blob: Blob; name: string }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const { decoded, choose } = useDecodedText(blob)
  const [wrap, setWrap] = useState(false)
  const zoom = useCssZoom()
  const [html, setHtml] = useState<{ for: string; html: string } | null>(null)
  const text = decoded?.text ?? ''
  const language = languageOf(name)

  useEffect(() => {
    if (!language || !text || text.length > HIGHLIGHT_MAX) return
    let cancelled = false
    void highlight(text, language)
      .then((value) => {
        if (!cancelled && value !== null) setHtml({ for: text, html: value })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [text, language])

  const lines = useMemo(() => (text.match(/\n/g)?.length ?? 0) + 1, [text])
  const highlighted = html?.for === text ? html.html : null

  if (!decoded) return null
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-none items-center gap-1 border-b border-outline-variant px-2 py-1">
        <span className="min-w-0 flex-1 truncate px-2 text-label-m text-on-surface-variant">
          {t('file.lines', { count: lines })}
          {', '}
          {t('file.encoding', { name: decoded.encoding.toUpperCase() })}
        </span>
        <MenuButton
          label={t('file.changeEncoding')}
          icon="description"
          entries={[
            { heading: t('file.encodingHeading') },
            ...ENCODINGS.map((encoding) => ({
              label: encoding.toUpperCase(),
              checked: encoding === decoded.encoding,
              onSelect: () => choose(encoding),
            })),
          ]}
        />
        <IconButton
          icon="wrapText"
          label={wrap ? t('file.noWrap') : t('file.wrap')}
          onClick={() => setWrap((value) => !value)}
        />
        <IconButton
          icon="contentCopy"
          label={t('file.copyAll')}
          onClick={() =>
            void navigator.clipboard
              ?.writeText(text)
              .then(() => snack(t('file.copied')))
              .catch(() => snack(t('file.notCopied')))
          }
        />
      </div>
      <div className="cp-code min-h-0 flex-1 overflow-auto" tabIndex={0} aria-label={name}>
        <div className={wrap ? 'flex w-full' : 'flex min-w-max'} style={{ zoom }}>
          {!wrap && (
            <pre
              aria-hidden="true"
              className="m-0 flex-none py-3 pr-3 pl-4 text-right text-on-surface-variant select-none"
            >
              {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
            </pre>
          )}
          {highlighted !== null ? (
            <pre
              className={`m-0 py-3 pr-4 ${wrap ? 'pl-4 break-words whitespace-pre-wrap' : ''}`}
              style={wrap ? { width: '100%', minWidth: 0 } : undefined}
              // highlight.js escapes the text; it only adds its own spans.
              dangerouslySetInnerHTML={{ __html: highlighted }}
            />
          ) : (
            <pre className={`m-0 py-3 pr-4 ${wrap ? 'pl-4 break-words whitespace-pre-wrap' : ''}`}>
              {text}
            </pre>
          )}
        </div>
      </div>
    </div>
  )
}
