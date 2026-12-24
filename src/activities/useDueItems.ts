import { useMemo } from 'react'
import { cvProblemOf, useCvAssignmentList, useCvDeadlines } from '../api/useCampusVirtualActivities'
import { useDeadlines } from '../api/useDeadlines'
import { useAuth } from '../auth'
import { useMinute } from '../i18n/format'
import { emptinessOf } from './howRead'
import type { InfoProblem } from './info'
import { mergeDue, pastAssignments } from './items'

/**
 * Deadlines' and Today's rows: the student's own and Campus Virtual's. For Campus Virtual's
 * assignments it reads their rules from the list (the cut-off: past it, an assignment is closed).
 * It never reads an assignment's detail: behind it Campus Virtual logs "feedback viewed" when the
 * assignment has feedback, and a list mustn't log views of assignments the student didn't open.
 * An extension counts when the API knows it (`extensionDue` on the timeline's entry or the list's,
 * remembered by the server from the student's own opens, #195); the assignment's panel always
 * shows it. Nothing saved from Campus Virtual
 * shows once it isn't connected.
 */
export function useDueItems({ past = false }: { past?: boolean } = {}) {
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const now = useMinute()
  const own = useDeadlines()
  const cv = useCvDeadlines(linked)
  const cvProblem: InfoProblem | null = linked ? cvProblemOf(cv.error) : 'notLinked'
  const usable = linked && cvProblem !== 'notConnected'
  const cvData = usable ? cv.data : undefined
  const anyAssignment = cvData?.some((deadline) => deadline.module === 'assign') ?? false
  // Deadlines' Past needs the list even when no assignment is on the timeline any more.
  const list = useCvAssignmentList(usable && (anyAssignment || past))
  const byCmid = useMemo(
    () => new Map((list.data ?? []).map((assignment) => [assignment.cmid, assignment])),
    [list.data],
  )
  const extensions = useMemo(() => {
    const known = new Map<number, number>()
    for (const assignment of list.data ?? [])
      if (assignment.extensionDue) known.set(assignment.cmid, Date.parse(assignment.extensionDue))
    return known
  }, [list.data])
  // The same rows (the same objects) until the data or the minute changes: rows down the tree
  // that take one compare it, and skip rendering again when it is unchanged (#191).
  const items = useMemo(
    () => mergeDue(own.data, cvData, { assignments: byCmid, extensions, now }),
    [own.data, cvData, byCmid, extensions, now],
  )
  const ended = useMemo(() => {
    if (!past || !usable) return []
    const listed = new Set(
      items.flatMap((item) =>
        item.source === 'cv' && item.deadline.cmid !== null ? [item.deadline.cmid] : [],
      ),
    )
    return pastAssignments(list.data, listed, now)
  }, [past, usable, items, list.data, now])
  const source = !linked ? 'unlinked' : usable ? cv : 'notConnected'
  /** What it says that there is no deadline: "nothing" only when both were just read. */
  const empty = emptinessOf(own, source, now)
  return { items, ended, own, cv, cvProblem, empty, linked, now }
}
