/** Campus Virtual's address when a deadline carries none to read it from. */
const fallbackBase = 'https://cv.upt.ro'

/** The site part of a Campus Virtual link (`https://cv.upt.ro`, or a test Moodle's), if it is one. */
function siteOf(link: string | null | undefined): string | null {
  if (!link) return null
  try {
    const url = new URL(link)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    // Moodle may live under a path (`https://host/moodle/mod/…`): keep what comes before /mod/.
    const at = url.pathname.indexOf('/mod/')
    return url.origin + (at > 0 ? url.pathname.slice(0, at) : '')
  } catch {
    return null
  }
}

/**
 * "Open on Campus Virtual" for an activity: its own page, `/mod/<module>/view.php?id=<cmid>`
 * (web-v1 plan note 7), never the course page when the activity is known. The site comes from the
 * link Campus Virtual gave with the deadline, so a test Moodle's deadlines open the test Moodle.
 */
export function activityUrl({
  module,
  cmid,
  link,
  courseId,
}: {
  module: string
  cmid: number | null
  link?: string | null
  courseId?: number | null
}): string | null {
  const site = siteOf(link) ?? fallbackBase
  if (cmid !== null && /^[a-z0-9_]+$/.test(module))
    return `${site}/mod/${module}/view.php?id=${cmid}`
  if (link && siteOf(link)) return link
  if (courseId) return `${site}/course/view.php?id=${courseId}`
  return null
}
