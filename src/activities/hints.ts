import type { CvDeadline } from '../api/useCampusVirtualActivities'

/**
 * What a panel opened from a Campus Virtual deadline needs to keep its header and link if that
 * deadline leaves the timeline while the panel is open (handed in, a reload after the due date):
 * the deadline as it was, per activity, for this tab only.
 */
const storageKey = 'campuspulse.activityHints'

function read(): Record<string, CvDeadline> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}')
    return value && typeof value === 'object' ? (value as Record<string, CvDeadline>) : {}
  } catch {
    return {}
  }
}

export function rememberActivity(deadline: CvDeadline) {
  if (deadline.cmid === null) return
  const all = read()
  all[String(deadline.cmid)] = deadline
  // The newest 50 are plenty for one tab's panels.
  const kept = Object.fromEntries(Object.entries(all).slice(-50))
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(kept))
  } catch {
    // storage full or blocked: the panel shows less after the deadline leaves
  }
}

export function activityHint(cmid: number): CvDeadline | null {
  return read()[String(cmid)] ?? null
}
