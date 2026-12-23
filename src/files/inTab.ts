import { viewerOf, type ViewerKind } from './kinds'

/** What a browser shows as what it is, without running anything in it. */
const AS_IT_IS = /^(image\/(png|jpeg|gif|webp|avif|bmp)|audio\/.+|video\/.+|application\/pdf)$/
const WRITTEN = new Set<ViewerKind>(['text', 'html', 'markdown', 'csv'])
/** Text, and what a browser would take for a page of this site. */
const AS_TEXT = /^text\/|[/+]xml$|html|javascript|json$/

/**
 * A file of the student's as a tab of this site may open it: pictures, sound, film and PDF as they
 * are, everything written as plain text. Null: only to be saved.
 */
export function inTab(file: File): Blob | null {
  const type = file.type.split(';')[0].trim().toLowerCase()
  // By name first: code often comes without a type, or with a wrong one (`main.ts`, a video).
  if (WRITTEN.has(viewerOf(file.name)) || AS_TEXT.test(type))
    return new Blob([file], { type: 'text/plain;charset=utf-8' })
  return AS_IT_IS.test(type) ? file : null
}
