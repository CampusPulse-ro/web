import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { DueItem } from '../activities/items'
import { useDueItems } from '../activities/useDueItems'
import { useDueLabel, useRelativeDue } from '../i18n/due'

export type CvDue = Extract<DueItem, { source: 'cv' }>

/**
 * What each course wants from the student next, from Campus Virtual's timeline (the rows of
 * Deadlines): its open items by course id, soonest first (late ones first of all). Closed ones
 * (past their cut-off) are left out: nothing can be done there. `dueNext` says which one a card shows.
 */
export function useCourseDue() {
  const { items, now } = useDueItems()
  const byCourse = useMemo(() => {
    const map = new Map<number, CvDue[]>()
    for (const item of items) {
      if (item.source !== 'cv' || item.closed) continue
      const id = item.deadline.course?.id
      if (id === undefined) continue
      map.set(id, [...(map.get(id) ?? []), item])
    }
    return map
  }, [items])
  const of = useCallback((courseId: number) => byCourse.get(courseId) ?? [], [byCourse])
  return { of, now }
}

/** "Lab 6 report, Mon 23:59" and, once late, "12 h late": an item's line on a card or row. */
export function useDueLine() {
  const { t } = useTranslation()
  const label = useDueLabel()
  const relative = useRelativeDue()
  return (item: CvDue, now: number) => {
    const late = item.dueAt < now
    return {
      late,
      text: late
        ? t('courses.dueLate', { name: item.title, late: relative(item.dueAt, now) })
        : t('courses.dueLine', {
            name: item.title,
            when: label(item.dueAt, now, { inside: true }),
          }),
    }
  }
}
