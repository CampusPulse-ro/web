import { useMemo } from 'react'
import { cvProblemOf, useCvAssignmentList, useCvDeadlines } from '../api/useCampusVirtualActivities'
import { useDeadlines } from '../api/useDeadlines'
import { useAuth } from '../auth'
import { useMinute } from '../i18n/format'
import type { InfoProblem } from './info'
import { mergeDue, pastAssignments } from './items'

/**
 * Deadlines' and Today's rows: the student's own and Campus Virtual's. For Campus Virtual's
 * assignments it reads their rules from the list (the cut-off: past it, an assignment is closed).
 * It never reads an assignment's detail: behind it Campus Virtual logs "feedback viewed" when the
 * assignment has feedback, and a list mustn't log views of assignments the student didn't open.
 * An extension counts when the list knows it (`extensionDue`, remembered by the server from the
 * student's own opens); the assignment's panel always shows it. Nothing saved from Campus Virtual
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
    for (const assignment of list.data ?? []) {
      // Not in the contract yet: the API adds it to the list items when it knows it.
      const extension = (assignment as { extensionDue?: string | null }).extensionDue
      if (extension) known.set(assignment.cmid, Date.parse(extension))
    }
    return known
  }, [list.data])
  const items = mergeDue(own.data, cvData, { assignments: byCmid, extensions, now })
  const listed = new Set(
    items.flatMap((item) =>
      item.source === 'cv' && item.deadline.cmid !== null ? [item.deadline.cmid] : [],
    ),
  )
  const ended = past && usable ? pastAssignments(list.data, listed, now) : []
  return { items, ended, own, cv, cvProblem, linked, now }
}
