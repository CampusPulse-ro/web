/**
 * Moodle's HTML as plain text, one line per paragraph or line break, entities decoded. Parsed
 * inertly (`DOMParser` runs no script and loads nothing).
 */
export function htmlToText(html: string): string {
  const marked = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
  const text = new DOMParser().parseFromString(marked, 'text/html').body.textContent ?? ''
  return text.replace(/\n{3,}/g, '\n\n').trim()
}
