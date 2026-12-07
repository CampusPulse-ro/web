import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_MESSAGE_BYTES, messageBytes } from '../api/useCvChat'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { Reveal } from '../components/Reveal'
import { useMedia } from '../design/media'
import { readDraft, writeDraft } from './drafts'

/** The counter shows from here on (Moodle's limit is 4096 bytes). */
const COUNT_FROM = MAX_MESSAGE_BYTES - 400

/**
 * Writing a message (`courses-ux/08` §8.5): a text area that grows to 8 lines, Enter sends and
 * Shift+Enter is a new line (on a touch screen Enter is a new line and the button sends); the
 * button's name says where it goes (no dialog: Sebastian's decision). The draft is kept per
 * conversation on this device. Under it, "Text only" opens what Campus Virtual messages can't do.
 */
export function MessageComposer({
  draftKey,
  name,
  disabledReason,
  onSend,
  autoFocus = false,
}: {
  draftKey: string
  /** Who reads it: "Write to {name}…", "Send to {name}". */
  name: string
  /** Why Send can't be used now (offline), shown beside it. */
  disabledReason: string | null
  onSend: (text: string) => void
  autoFocus?: boolean
}) {
  const { t } = useTranslation()
  const coarse = useMedia('(pointer: coarse)')
  const [text, setText] = useState(() => readDraft(draftKey))
  const [info, setInfo] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const hintId = useId()
  const infoId = useId()

  // Grows with the text up to its max height (CSS), then scrolls.
  useLayoutEffect(() => {
    const element = area.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [text])

  useEffect(() => {
    if (autoFocus) area.current?.focus({ preventScroll: true })
  }, [autoFocus])

  const bytes = messageBytes(text)
  const tooLong = bytes > MAX_MESSAGE_BYTES
  const empty = text.trim() === ''
  const blocked = empty || tooLong || disabledReason !== null

  const change = (value: string) => {
    setText(value)
    writeDraft(draftKey, value)
  }
  const send = () => {
    if (blocked) return
    const message = text.trim()
    change('')
    onSend(message)
    area.current?.focus()
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor={`${hintId}-field`}>
          {t('msg.placeholder', { name })}
        </label>
        <textarea
          id={`${hintId}-field`}
          ref={area}
          rows={1}
          value={text}
          placeholder={t('msg.placeholder', { name })}
          aria-describedby={hintId}
          aria-invalid={tooLong || undefined}
          className="cp-field max-h-56 min-h-12 flex-1 resize-none py-3"
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || coarse || event.nativeEvent.isComposing)
              return
            event.preventDefault()
            send()
          }}
        />
        <IconButton
          icon="send"
          variant="tonal"
          size="lg"
          label={t('msg.send', { name })}
          disabled={blocked}
          onClick={send}
          className="flex-none"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 px-1">
        <button
          type="button"
          className="cp-link flex items-center gap-1 text-body-s text-on-surface-variant"
          aria-expanded={info}
          aria-controls={infoId}
          onClick={() => setInfo(!info)}
        >
          {t('msg.textOnly')}
          <Icon name="info" size={16} />
        </button>
        <span id={hintId} className="sr-only">
          {coarse ? t('msg.sendHintTouch') : t('msg.sendHint')}
        </span>
        <span className="flex-1" />
        {disabledReason && (
          <span className="text-body-s text-on-surface-variant">{disabledReason}</span>
        )}
        {bytes >= COUNT_FROM && (
          <span
            className={`text-body-s tabular-nums ${tooLong ? 'text-error' : 'text-on-surface-variant'}`}
            aria-live="polite"
          >
            {tooLong
              ? t('msg.tooLong', { over: bytes - MAX_MESSAGE_BYTES })
              : t('msg.bytesLeft', { left: MAX_MESSAGE_BYTES - bytes })}
          </span>
        )}
      </div>
      <Reveal show={info}>
        <p id={infoId} className="m-0 px-1 pt-1 text-body-s text-on-surface-variant">
          {t('msg.textOnlyMore')}
        </p>
      </Reveal>
    </div>
  )
}
