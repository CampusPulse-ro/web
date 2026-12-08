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

/** The answer the API takes for `draft` (always the question's whole response, §6.4). */
export function answerOf(question: CvQuizQuestion, draft: Draft): CvQuizAnswer {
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
    case 'essay':
      return {
        ...base,
        text:
          question.input.essay?.format === 'editor'
            ? cleanEssayHtml(draft.text ?? '')
            : (draft.text ?? ''),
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

/**
 * An editor essay's HTML as it is kept and sent: only the editor's own formatting, links to web
 * and mail addresses; anything else (scripts, styles, other tags) goes, its text stays.
 */
export function cleanEssayHtml(html: string): string {
  if (!html) return ''
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ESSAY_TAGS,
    ALLOWED_ATTR: ['href'],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:)/i,
  })
}

/** The essay's words as text (the editor's HTML read as text), for counting and "answered". */
export function essayText(question: CvQuizQuestion, text: string): string {
  return question.input?.essay?.format === 'editor' ? htmlToPlain(text) : text
}

/** Plain text written in the essay's editor, as the HTML Moodle stores: paragraphs, line breaks. */
export function plainToHtml(text: string): string {
  const escape = (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escape(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('')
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
