import { cmRef, convRef, discussionRef, gradesRef, type PanelRef } from '../activities/refs'

/** Where a notification leads: a panel here, a page here, or (last) Campus Virtual's own page. */
export type Destination =
  | { kind: 'panel'; ref: PanelRef }
  | { kind: 'page'; path: string }
  | { kind: 'external'; url: string }
  /** Campus Virtual's access has ended: connect it again. */
  | { kind: 'connect' }
  /** A semester's timetable needs the student's group, or their subjects. */
  | { kind: 'timetable'; step: 'group' | 'subjects' }

/**
 * An inbox item's `target` (api #93): `conversation:<id>`, `grades:<courseId>`,
 * `discussion:<id>`, `quiz:<cmid>` / `choice:<cmid>` (a reminder that it opens, api #100),
 * `connect` (Campus Virtual's access has ended, api #181), `group` / `subjects` (what a semester's
 * timetable needs, api #187), or a Campus Virtual address, which opens here when it names an
 * activity, a course or the messages.
 */
export function destinationOf(target: string | null): Destination | null {
  if (!target) return null
  if (target === 'connect') return { kind: 'connect' }
  if (target === 'group' || target === 'subjects') return { kind: 'timetable', step: target }
  const conversation = /^conversation:(\d{1,12})$/.exec(target)
  if (conversation) return { kind: 'panel', ref: convRef(conversation[1]) }
  const grades = /^grades:(\d{1,12})$/.exec(target)
  if (grades) return { kind: 'panel', ref: gradesRef(Number(grades[1])) }
  const discussion = /^discussion:(\d{1,12})$/.exec(target)
  if (discussion) return { kind: 'panel', ref: discussionRef(Number(discussion[1])) }
  const activity = /^(?:quiz|choice):(\d{1,12})$/.exec(target)
  if (activity) return { kind: 'panel', ref: cmRef(Number(activity[1])) }
  let url: URL
  try {
    url = new URL(target)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const id = Number(url.searchParams.get('id'))
  if (/\/mod\/[a-z0-9_]+\/view\.php$/.test(url.pathname) && Number.isInteger(id) && id > 0)
    return { kind: 'panel', ref: cmRef(id) }
  if (url.pathname.endsWith('/course/view.php') && Number.isInteger(id) && id > 0)
    return { kind: 'page', path: `/courses/${id}` }
  if (url.pathname.endsWith('/message/index.php')) return { kind: 'page', path: '/messages' }
  const discussionId = Number(url.searchParams.get('d'))
  if (
    url.pathname.endsWith('/mod/forum/discuss.php') &&
    Number.isInteger(discussionId) &&
    discussionId > 0
  )
    return { kind: 'panel', ref: discussionRef(discussionId) }
  return { kind: 'external', url: url.toString() }
}
