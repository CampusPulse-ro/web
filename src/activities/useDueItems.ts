import { useMemo } from 'react'
import {
  cvProblemOf,
  useCvAssignmentDetails,
  useCvAssignmentList,
  useCvDeadlines,
} from '../api/useCampusVirtualActivities'
import { useDeadlines } from '../api/useDeadlines'
import { useAuth } from '../auth'
import { useMinute } from '../i18n/format'
import type { InfoProblem } from './info'
import { mergeDue } from './items'

/**
 * Deadlines' and Today's rows: the student's own and Campus Virtual's. For Campus Virtual's
 * assignments it also reads their rules (the cut-off: past it, an assignment is closed) and, for
 * the overdue ones, whether the student has an extension (the row then counts to it). Nothing
 * saved from Campus Virtual shows once it isn't connected.
 */
export function useDueItems() {
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const now = useMinute()
  const own = useDeadlines()
  const cv = useCvDeadlines(linked)
  const cvProblem: InfoProblem | null = linked ? cvProblemOf(cv.error) : 'notLinked'
  const usable = linked && cvProblem !== 'notConnected'
  const cvData = usable ? cv.data : undefined
  const anyAssignment = cvData?.some((deadline) => deadline.module === 'assign') ?? false
  const list = useCvAssignmentList(usable && anyAssignment)
  const byCmid = useMemo(
    () => new Map((list.data ?? []).map((assignment) => [assignment.cmid, assignment])),
    [list.data],
  )
  const overdue = (cvData ?? []).flatMap((deadline) => {
    const rules = deadline.cmid !== null ? byCmid.get(deadline.cmid) : undefined
    return deadline.module === 'assign' && rules && Date.parse(deadline.dueAt) < now
      ? [{ courseId: rules.courseId, id: rules.id }]
      : []
  })
  const details = useCvAssignmentDetails(overdue)
  const extensions = new Map<number, number>()
  for (const detail of details) {
    const data = detail.data
    if (data?.submission.extensionDueAt)
      extensions.set(data.assignment.cmid, Date.parse(data.submission.extensionDueAt))
  }
  const items = mergeDue(own.data, cvData, { assignments: byCmid, extensions, now })
  return { items, own, cv, cvProblem, linked, now }
}
