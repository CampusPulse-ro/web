import DOMPurify from 'dompurify'

/** Ours, in HTML that is otherwise somebody's: a quiz question's gaps and its frozen answers. */
const OUR_MARKS = ['data-cp-gap', 'data-cp-answer', 'data-cp-unseen']

const cleaned = new Map<string, string>()

/**
 * HTML that somebody else wrote (a teacher's page, a classmate's post, a Markdown file), as the app may
 * hold it. The API cleans Campus Virtual's before; this doesn't count on it, since the page that shows it
 * is ours. No scripts, frames, forms or styles of a page; no names or classes, which our own code and
 * looks go by; no areas on a picture, which are links that don't look like one. The addresses that stay
 * are looked at when they are followed (`OtherHtml`).
 */
export function cleanHtml(html: string): string {
  if (!html) return ''
  const known = cleaned.get(html)
  if (known !== undefined) return known
  const root = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'style',
      'form',
      'button',
      'textarea',
      'select',
      'option',
      'map',
      'area',
      'dialog',
    ],
    FORBID_ATTR: [
      'id',
      'name',
      'for',
      'class',
      'usemap',
      'tabindex',
      'popover',
      'role',
      'autoplay',
    ],
    ALLOW_DATA_ATTR: false,
    ADD_ATTR: OUR_MARKS,
    RETURN_DOM: true,
  })
  if (!root) return ''
  // A task list's boxes, an answer already given: to be seen only.
  for (const field of root.querySelectorAll('input'))
    if (field.type === 'checkbox' || field.type === 'radio') field.disabled = true
    else field.remove()
  const result = root.innerHTML
  // The page draws the same texts again and again; not more of them than a long course has.
  if (cleaned.size > 500) cleaned.clear()
  cleaned.set(html, result)
  return result
}
