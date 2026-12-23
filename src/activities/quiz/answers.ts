import DOMPurify from 'dompurify'
import type { CvQuizAnswer, CvQuizQuestion } from '../../api/useCvQuizzes'

/**
 * What the student has put in a question, as the controls hold it (UX spec 06 §6.6), and the
 * answer the API takes for it (`CampusVirtualQuizAnswer`, by the question's input kind).
 */
export interface Draft {
  choice?: string | null
  choices?: string[]
  text?: string
  unit?: string | null
  /** Matching: stem id → option value. Gaps: gap id → its values. */
  parts?: Record<string, string[]>
  order?: string[]
}

/** The question's answer as Campus Virtual has it now (the read's own state). */
export function draftOf(question: CvQuizQuestion): Draft {
  const input = question.input
  if (!input) return {}
  switch (input.kind) {
    case 'oneChoice':
      return { choice: input.options?.find((o) => o.selected)?.value ?? null }
    case 'severalChoices':
      return { choices: (input.options ?? []).filter((o) => o.selected).map((o) => o.value) }
    case 'text':
      return { text: input.text ?? '', unit: input.unit ?? null }
    case 'essay':
      // The editor's answer stays HTML (the small editor's formatting), cleaned.
      return {
        text:
          input.essay?.format === 'editor'
            ? cleanEssayHtml(input.essay.text)
            : (input.essay?.text ?? ''),
      }
    case 'matching':
      return {
        parts: Object.fromEntries(
          (input.stems ?? []).map((stem) => [stem.id, stem.value ? [stem.value] : []]),
        ),
      }
    case 'ordering':
      return { order: (input.items ?? []).map((item) => item.key) }
    case 'gaps':
      return { parts: Object.fromEntries((input.gaps ?? []).map((gap) => [gap.id, gap.values])) }
    default:
      return {}
  }
}

/** The answer the API takes for `draft` (always the question's whole response, §6.4). `unheard`: an
 * answer to it went out without a word back, so Campus Virtual may have that one, and not what the
 * question was last read with. */
export function answerOf(question: CvQuizQuestion, draft: Draft, unheard = false): CvQuizAnswer {
  const base: CvQuizAnswer = {
    slot: question.slot,
    sequenceCheck: question.sequenceCheck,
    savedAt: question.savedAt,
  }
  switch (question.input?.kind) {
    case 'oneChoice':
      return { ...base, choice: draft.choice ?? null }
    case 'severalChoices':
      return { ...base, choices: draft.choices ?? [] }
    case 'text':
      return { ...base, text: draft.text ?? '', unit: draft.unit ?? null }
    case 'essay': {
      const { format, text: saved } = question.input.essay ?? { format: 'plain', text: '' }
      const text = draft.text ?? ''
      // It takes files only: no text, not even an empty one.
      if (format === 'none') return { ...base, text: null }
      if (format !== 'editor') return { ...base, text }
      // Not changed here: null keeps it as it was written there, with what this editor can't hold.
      const unchanged = !unheard && text === cleanEssayHtml(saved)
      return { ...base, text: unchanged ? null : cleanEssayHtml(text) }
    }
    case 'matching':
    case 'gaps':
      return { ...base, parts: draft.parts ?? {} }
    case 'ordering':
      return { ...base, order: draft.order ?? null }
    default:
      return base
  }
}

/** Whether the draft says anything (the question map's "Answered"). */
export function answered(question: CvQuizQuestion, draft: Draft): boolean {
  switch (question.input?.kind) {
    case 'oneChoice':
      return !!draft.choice
    case 'severalChoices':
      return (draft.choices?.length ?? 0) > 0
    case 'text':
      return !!draft.text?.trim()
    case 'essay':
      return (
        !!essayText(question, draft.text ?? '').trim() ||
        (question.input.essay?.files.length ?? 0) > 0
      )
    case 'matching':
    case 'gaps':
      return Object.values(draft.parts ?? {}).some((values) => values.some((v) => v !== ''))
    case 'ordering':
      return true
    default:
      return question.state !== 'notAnswered'
  }
}

/** What the essay editor may keep: paragraphs, bold, italic, lists, code and links (http, mail). */
const ESSAY_TAGS = ['p', 'br', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'code', 'pre', 'a']

/** What stands on a line of its own without being a paragraph of the editor's. */
const LINES = 'h1, h2, h3, h4, h5, h6, div, blockquote, section, article, dt, dd, caption, tr'

/** Headings, table rows and the like as paragraphs: only their looks go, and no two lines (or cells)
 * run into one word. */
function linesAsParagraphs(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  for (const cell of body.querySelectorAll('td, th')) cell.replaceWith(...cell.childNodes, ' ')
  for (const line of body.querySelectorAll(LINES)) {
    // One with lines of its own inside: those are the paragraphs.
    if (line.querySelector(`p, ul, ol, pre, ${LINES}`)) continue
    const paragraph = document.createElement('p')
    paragraph.append(...line.childNodes)
    line.replaceWith(paragraph)
  }
  // Paragraphs left in a table would be moved out of it when this is read again.
  for (const part of body.querySelectorAll('table, thead, tbody, tfoot, tr'))
    part.replaceWith(...part.childNodes)
  return body.innerHTML
}

/**
 * An editor essay's HTML as it is kept and sent: only the editor's own formatting, links to web
 * and mail addresses; anything else (scripts, styles, other tags) goes, its text stays.
 */
export function cleanEssayHtml(html: string): string {
  if (!html) return ''
  return DOMPurify.sanitize(linesAsParagraphs(html), {
    ALLOWED_TAGS: ESSAY_TAGS,
    ALLOWED_ATTR: ['href'],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:)/i,
  })
}

/** Says nothing: Campus Virtual's own editors put it on every paragraph. */
const PLAIN_STYLE = /^\s*(text-align:\s*(left|start);?\s*)?$/

/** Whether an essay has formatting that the editor here can't hold (a table, a heading, a colour), so
 * that changing the answer here takes it away. */
export function hasMoreFormatting(html: string): boolean {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  return [...body.querySelectorAll('*')].some(
    (element) =>
      ![...ESSAY_TAGS, 'div', 'span'].includes(element.localName) ||
      !PLAIN_STYLE.test(element.getAttribute('style') ?? ''),
  )
}

/** The essay's words as text (the editor's HTML read as text), for counting and "answered". */
export function essayText(question: CvQuizQuestion, text: string): string {
  return question.input?.essay?.format === 'editor' ? htmlToPlain(text) : text
}

/** An answer in words, to read and to copy. */
export function inWords({ input }: CvQuizQuestion, draft: Draft): string {
  const words = (options: { value: string; html: string }[] | null | undefined, values: string[]) =>
    values.map((value) => htmlToPlain(options?.find((one) => one.value === value)?.html ?? value))
  switch (input?.kind) {
    case 'oneChoice':
      return words(input.options, draft.choice ? [draft.choice] : []).join('')
    case 'severalChoices':
      return words(input.options, draft.choices ?? []).join('\n')
    case 'matching':
      return (input.stems ?? [])
        .filter(({ id }) => draft.parts?.[id]?.length)
        .map(
          ({ id, html }) =>
            `${htmlToPlain(html)}: ${words(input.options, draft.parts![id]).join()}`,
        )
        .join('\n')
    case 'gaps':
      return (input.gaps ?? [])
        .map(({ id, options }, at) => ({
          at,
          said: words(options, draft.parts?.[id] ?? []).join(),
        }))
        .filter(({ said }) => said)
        .map(({ at, said }) => `${at + 1}: ${said}`)
        .join('\n')
    case 'ordering':
      return (draft.order ?? [])
        .map((key) => htmlToPlain(input.items?.find((item) => item.key === key)?.html ?? key))
        .map((item, at) => `${at + 1}. ${item}`)
        .join('\n')
    case 'essay':
      return input.essay?.format === 'editor' ? htmlToPlain(draft.text ?? '') : (draft.text ?? '')
    default:
      return [draft.text, draft.unit].filter(Boolean).join(' ')
  }
}

/**
 * What is pasted in the essay's editor, as HTML of the editor's own, or null: its plain text is what
 * the student copied. Code copied from an editor like VS Code comes as styled boxes that keep its
 * lines and indentation only through their styles, which don't come in.
 */
export function pastedHtml(html: string): string | null {
  if (!html || (/white-space:\s*pre/i.test(html) && !/<pre\b/i.test(html))) return null
  return cleanEssayHtml(html)
}

/** An editor essay's stored HTML as text to edit: paragraphs and breaks become new lines. */
export function htmlToPlain(html: string): string {
  if (!html) return ''
  const document = new DOMParser().parseFromString(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
      .replace(/<\/(li|div|h\d)>/gi, '\n'),
    'text/html',
  )
  return (document.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

/** Words in a text, as Moodle counts them for an essay's limits. */
export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}
