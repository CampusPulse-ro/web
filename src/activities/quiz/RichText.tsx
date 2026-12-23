import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import type { IconName } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { TextField } from '../../components/TextField'
import { cleanEssayHtml, htmlToPlain, pastedHtml } from './answers'

/** Typing starts inside a paragraph, so what follows (lists, more paragraphs) nests right. */
const EMPTY = '<p><br></p>'

type Format = 'bold' | 'italic' | 'bullets' | 'numbers' | 'code' | 'link'

const TOOLS: { format: Format; icon: IconName }[] = [
  { format: 'bold', icon: 'formatBold' },
  { format: 'italic', icon: 'formatItalic' },
  { format: 'bullets', icon: 'formatListBulleted' },
  { format: 'numbers', icon: 'formatListNumbered' },
  { format: 'code', icon: 'code' },
  { format: 'link', icon: 'link' },
]

const INLINE = new Set(['#text', 'B', 'STRONG', 'I', 'EM', 'CODE', 'A', 'BR', 'SPAN'])
const BLOCK = new Set(['P', 'UL', 'OL', 'PRE'])

/**
 * Text straight in the editor (after deleting everything, the browser leaves a bare line) goes
 * into a paragraph, so a list or a new paragraph after it doesn't end up inside it. The nodes are
 * moved, not rebuilt: the caret stays where it was.
 */
function normalize(root: HTMLElement) {
  let run: Node[] = []
  const wrap = (before: Node | null) => {
    if (run.length === 0) return
    const paragraph = document.createElement('p')
    root.insertBefore(paragraph, before)
    paragraph.append(...run)
    run = []
  }
  for (const node of [...root.childNodes]) {
    if (INLINE.has(node.nodeName)) run.push(node)
    else wrap(node)
  }
  wrap(null)
  // A list (or a paragraph) the browser put inside a paragraph comes out to its own level.
  for (const paragraph of [...root.querySelectorAll('p')]) {
    if (![...paragraph.children].some((child) => BLOCK.has(child.tagName))) continue
    const parts: Node[] = []
    let inline: Node[] = []
    const close = () => {
      if (inline.length === 0) return
      const part = document.createElement('p')
      part.append(...inline)
      parts.push(part)
      inline = []
    }
    for (const node of [...paragraph.childNodes]) {
      if (node instanceof HTMLElement && BLOCK.has(node.tagName)) {
        close()
        parts.push(node)
      } else inline.push(node)
    }
    close()
    paragraph.replaceWith(...parts)
  }
}

/** The element around the caret, if it's one of these tags inside the editor. */
function closest(root: HTMLElement, tags: string[]): HTMLElement | null {
  const node = window.getSelection()?.anchorNode ?? null
  let element = node instanceof HTMLElement ? node : (node?.parentElement ?? null)
  while (element && element !== root) {
    if (tags.includes(element.tagName)) return element
    element = element.parentElement
  }
  return null
}

/**
 * The essay's small editor (`courses-ux/06` §6.6, Moodle keeps HTML): bold, italic, bulleted and
 * numbered lists, code, links. A toolbar (one tab stop, arrows move inside it; Ctrl+B, Ctrl+I,
 * Ctrl+K), then the text. What it keeps is cleaned to those tags (`cleanEssayHtml`), pasted text
 * too. The browser's own editing does the rest (`contenteditable`).
 */
export function RichText({
  value,
  onChange,
  label,
  describedBy,
  disabled,
  lines,
}: {
  value: string
  onChange: (html: string) => void
  label: string
  describedBy?: string
  disabled: boolean
  lines: number
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const toolbar = useRef<HTMLDivElement>(null)
  const emitted = useRef<string | null>(null)
  const [active, setActive] = useState<Record<Format, boolean>>({
    bold: false,
    italic: false,
    bullets: false,
    numbers: false,
    code: false,
    link: false,
  })
  const [focusIndex, setFocusIndex] = useState(0)
  const [linking, setLinking] = useState<{ range: Range | null; href: string } | null>(null)
  const hrefId = useId()

  // The value from outside (a re-read) replaces the text; what this editor sent doesn't.
  useEffect(() => {
    const element = box.current
    if (!element || value === emitted.current) return
    element.innerHTML = cleanEssayHtml(value) || EMPTY
    emitted.current = value
  }, [value])

  // Paragraphs on Enter, not divs; bold and italic as tags, not styles.
  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p')
    document.execCommand('styleWithCSS', false, 'false')
  }, [])

  // Which tools are on where the caret is.
  useEffect(() => {
    const update = () => {
      const element = box.current
      if (!element || !element.contains(window.getSelection()?.anchorNode ?? null)) return
      setActive({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        bullets: document.queryCommandState('insertUnorderedList'),
        numbers: document.queryCommandState('insertOrderedList'),
        code: closest(element, ['CODE']) !== null,
        link: closest(element, ['A']) !== null,
      })
    }
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [])

  const emit = () => {
    const element = box.current
    if (!element) return
    if (!element.innerHTML.trim()) element.innerHTML = EMPTY
    else normalize(element)
    // Empty paragraphs (a trailing Enter) aren't sent.
    const cleaned = cleanEssayHtml(element.innerHTML).replace(/<p>(?:\s|&nbsp;|<br>)*<\/p>/g, '')
    // Only an empty paragraph left: nothing written.
    const html = htmlToPlain(cleaned).trim() ? cleaned : ''
    emitted.current = html
    onChange(html)
  }

  const toggleCode = () => {
    const element = box.current
    if (!element) return
    const code = closest(element, ['CODE'])
    if (code) {
      code.replaceWith(...code.childNodes)
      return
    }
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return
    const range = selection.getRangeAt(0)
    const wrapper = document.createElement('code')
    wrapper.append(range.extractContents())
    range.insertNode(wrapper)
    selection.selectAllChildren(wrapper)
  }

  const apply = (format: Format) => {
    const element = box.current
    if (!element || disabled) return
    element.focus()
    switch (format) {
      case 'bold':
        document.execCommand('bold')
        break
      case 'italic':
        document.execCommand('italic')
        break
      case 'bullets':
        document.execCommand('insertUnorderedList')
        break
      case 'numbers':
        document.execCommand('insertOrderedList')
        break
      case 'code':
        toggleCode()
        break
      case 'link': {
        const link = closest(element, ['A'])
        if (link) {
          // On a link: take the link off (its text stays).
          const selection = window.getSelection()
          selection?.selectAllChildren(link)
          document.execCommand('unlink')
          break
        }
        const selection = window.getSelection()
        const range =
          selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null
        setLinking({ range, href: 'https://' })
        return
      }
    }
    emit()
  }

  const linkInput = useRef<HTMLInputElement>(null)
  const linkOpen = linking !== null
  useEffect(() => {
    if (linkOpen) linkInput.current?.focus()
  }, [linkOpen])

  /** Back to the text, the selection as it was. */
  const restore = (range: Range | null) => {
    const element = box.current
    if (!element) return null
    element.focus()
    const selection = window.getSelection()
    if (range && selection) {
      selection.removeAllRanges()
      selection.addRange(range)
    }
    return selection
  }

  const cancelLink = () => {
    const range = linking?.range ?? null
    setLinking(null)
    restore(range)
  }

  const addLink = () => {
    if (!linking) return
    const href = linking.href.trim()
    const element = box.current
    setLinking(null)
    const selection = restore(linking.range)
    if (!element || !/^(https?:\/\/\S+|mailto:\S+)$/i.test(href)) return
    if (!selection || selection.isCollapsed) {
      // Nothing chosen: the address itself is the link's text.
      const anchor = document.createElement('a')
      anchor.href = href
      anchor.textContent = href
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      if (range) range.insertNode(anchor)
      else element.append(anchor)
    } else document.execCommand('createLink', false, href)
    emit()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    const format = key === 'b' ? 'bold' : key === 'i' ? 'italic' : key === 'k' ? 'link' : null
    if (!format) return
    event.preventDefault()
    apply(format)
  }

  // The toolbar is one tab stop; arrows, Home and End move inside it (WAI-ARIA toolbar).
  const onToolbarKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = TOOLS.length - 1
    const next =
      event.key === 'ArrowRight'
        ? focusIndex === last
          ? 0
          : focusIndex + 1
        : event.key === 'ArrowLeft'
          ? focusIndex === 0
            ? last
            : focusIndex - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (next === null) return
    event.preventDefault()
    setFocusIndex(next)
    toolbar.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-md bg-surface-container-highest">
      <div
        ref={toolbar}
        role="toolbar"
        aria-label={t('quiz.editor.toolbar')}
        aria-controls={`${hrefId}-text`}
        className="flex flex-wrap gap-0.5 border-b border-outline-variant px-1 py-0.5"
        onKeyDown={onToolbarKey}
      >
        {TOOLS.map(({ format, icon }, index) => (
          <IconButton
            key={format}
            icon={icon}
            size="md"
            label={t(`quiz.editor.${format}`)}
            aria-pressed={format === 'link' ? undefined : active[format]}
            tabIndex={index === focusIndex ? 0 : -1}
            disabled={disabled}
            className={active[format] ? 'text-primary' : 'text-on-surface-variant'}
            // Keep the editor's selection: the button doesn't take focus on a click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setFocusIndex(index)
              apply(format)
            }}
          />
        ))}
      </div>
      {/* The link's address, right under the toolbar (not a dialog: the text keeps its selection). */}
      {linking && (
        <form
          className="flex flex-wrap items-end gap-2 border-b border-outline-variant px-3 py-2"
          onSubmit={(event) => {
            event.preventDefault()
            addLink()
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            cancelLink()
          }}
        >
          <div className="min-w-48 flex-1">
            <TextField
              ref={linkInput}
              label={t('quiz.editor.address')}
              type="url"
              inputMode="url"
              value={linking.href}
              onChange={(event) =>
                setLinking((current) => current && { ...current, href: event.target.value })
              }
            />
          </div>
          <Button variant="text" type="button" onClick={cancelLink}>
            {t('quiz.start.cancel')}
          </Button>
          <Button type="submit" variant="tonal">
            {t('quiz.editor.addLink')}
          </Button>
        </form>
      )}
      <div
        ref={box}
        id={`${hrefId}-text`}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-describedby={describedBy}
        aria-disabled={disabled || undefined}
        contentEditable={!disabled}
        suppressContentEditableWarning
        tabIndex={disabled ? -1 : 0}
        // Only what the student does: passing through must not save (and so clean) the answer.
        onInput={emit}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          // Pasted from Word or a page: only the editor's own formatting comes in.
          const { clipboardData } = event
          const html = pastedHtml(clipboardData.getData('text/html'))
          const text = clipboardData.getData('text/plain')
          if (html === null && !text) return
          event.preventDefault()
          // As typed: the browser keeps its lines and spaces.
          if (html === null) document.execCommand('insertText', false, text)
          else document.execCommand('insertHTML', false, html)
          emit()
        }}
        style={{ minHeight: `${Math.max(4, Math.min(lines, 20)) * 1.5}rem` }}
        className="cp-essay max-h-[60vh] overflow-auto px-4 py-3 text-body-l outline-offset-[-2px] outline-primary focus-visible:outline-2"
      />
    </div>
  )
}
