import { sameWords } from '../api/once'

const PLAIN = new Set(['P', 'BR', 'DIV', 'SPAN'])

/** An attribute that changes nothing the reader sees. */
function harmless({ name, value }: Attr): boolean {
  const said = value.trim().toLowerCase()
  if (name === 'dir') return said !== 'rtl'
  // Moodle's own wrapper around a post written as plain text.
  if (name === 'class') return said === '' || said === 'text_to_html'
  // Its editor writes this on every paragraph.
  if (name === 'style') return /^(text-align:\s*(left|start)\s*;?\s*)?$/.test(said)
  return name === 'id' || name === 'lang'
}

const bare = (url: string) =>
  url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '')

/** An address Campus Virtual made a link of: written as text, it becomes one again. */
const isBareLink = (element: Element) =>
  element.tagName === 'A' &&
  element.children.length === 0 &&
  bare(element.textContent ?? '') === bare(element.getAttribute('href') ?? '')

/**
 * Whether a text is only paragraphs and line breaks, so that editing it as plain text loses nothing
 * (the phone app's rule). Anything not known to be harmless counts as formatting.
 */
export function isPlainHtml(html: string): boolean {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  const plain = (parent: Element): boolean =>
    [...parent.children].every(
      (child) =>
        isBareLink(child) ||
        (PLAIN.has(child.tagName) && [...child.attributes].every(harmless) && plain(child)),
    )
  return plain(body)
}

/** Spaces that HTML would take away: the ones a line begins with, and all but one of any others. */
const keepSpaces = (line: string) =>
  line.replace(/^ +| {2,}/g, (run, at: number) =>
    at === 0 ? '&nbsp;'.repeat(run.length) : '&nbsp;'.repeat(run.length - 1) + ' ',
  )

/**
 * Typed text as the paragraphs it is, code with its indentation. The API takes plain text too, but
 * reads one that has a tag in it as HTML: "use <br>" or "if (a <b && c> d)" in a programming course
 * would lose those words.
 */
export const textToHtml = (text: string) =>
  text
    .replace(/\u00a0/g, ' ')
    .replace(/\t/g, '    ')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .map((line) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
    .map((line) => `<p>${keepSpaces(line)}</p>`)
    .join('')

/** A post written as plain text (`isPlainHtml`), to be edited: `textToHtml` the other way round. */
export function editableText(html: string): string {
  const marked = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div)>/gi, '\n')
  const text = new DOMParser().parseFromString(marked, 'text/html').body.textContent ?? ''
  return (
    text
      // Plain spaces before the first tag aren't the post's; its own are the non-breaking ones.
      .replace(/^[ \t\r\n]+/, '')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\u00a0/g, ' ')
      .trimEnd()
  )
}

/**
 * Whether an edit that got no answer was made, from the post as it is now. By the text itself, not
 * only by its words: `a = b` made into `a == b` has the same ones. Null: it can't be told (Moodle
 * changed something in it, and the old text has the same words as the new one).
 */
export function isEditMade(now: string, before: string, wanted: string): boolean | null {
  const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
  if (flat(now) === flat(wanted)) return true
  if (flat(now) === flat(before)) return false
  return sameWords(before, wanted) ? null : sameWords(now, wanted)
}
