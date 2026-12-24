import { openOutside } from '../addresses'
import { useWorkspace } from '../workspace/context'
import { rememberActivity } from './hints'
import type { DueItem } from './items'
import { activityUrl } from './links'

/**
 * Opens a deadline's row: its activity, or the student's own deadline, in place (a panel, or a screen on
 * the phone); one of Campus Virtual's without an activity (a course or site event) on its page there.
 */
export function useOpenDue() {
  const ws = useWorkspace()
  return (item: DueItem, from: HTMLElement) => {
    if (item.source === 'cv') rememberActivity(item.deadline)
    if (item.ref) ws.open(item.ref, from)
    else if (item.source === 'cv') openDueOutside(item)
  }
}

/** The page on Campus Virtual of a deadline that has no activity. */
export function openDueOutside({ deadline }: Extract<DueItem, { source: 'cv' }>) {
  const url = activityUrl({
    module: deadline.module,
    cmid: deadline.cmid,
    link: deadline.url,
    courseId: deadline.course?.id,
  })
  if (url) openOutside(url)
}
