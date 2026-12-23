import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { useDueLabel, useRelativeDue } from '../i18n/due'
import { CourseAvatar } from './CourseAvatar'
import type { CourseLook } from './courseLook'
import type { DueItem } from './items'
import { KIND_ICON, kindOf } from './kinds'

/**
 * A Campus Virtual deadline in a list (D's `DueRow`): the course's shape, the activity's name,
 * what kind it is and its course, how long is left. The row opens the activity in place.
 */
export function CvDeadlineRow({
  item,
  look,
  now,
  onOpen,
  selected = false,
}: {
  item: Extract<DueItem, { source: 'cv' }>
  look: CourseLook | null
  now: number
  onOpen: (from: HTMLElement) => void
  selected?: boolean
}) {
  const { t } = useTranslation()
  const relative = useRelativeDue()
  const label = useDueLabel()
  const kind = kindOf(item.deadline.module)
  const late = item.dueAt < now && !item.closed && !item.ended
  const course = look?.short ?? item.deadline.course?.shortName
  return (
    <button
      type="button"
      className={`cp-item cp-item--three cp-item--due cp-state w-full text-left ${
        selected ? 'cp-item--selected' : ''
      }`}
      aria-current={selected ? 'true' : undefined}
      data-panel-origin={item.ref ?? undefined}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <CourseAvatar look={look} />
      <span className="cp-item-body">
        <span className="line-clamp-2 text-body-l">{item.title}</span>
        <span className="flex items-center gap-1.5 text-body-m text-on-surface-variant">
          <Icon name={KIND_ICON[kind]} size={16} />
          <span className="truncate">
            {course
              ? t('cvRow.kindCourse', { kind: t(`activity.kind.${kind}`), course })
              : t(`activity.kind.${kind}`)}
          </span>
        </span>
      </span>
      <span className="cp-item-trail">
        {/* Gone from the timeline (Past): only when it was due; it may well have been handed in. */}
        {!item.ended && (
          <span
            className={`text-label-l font-bold tabular-nums ${
              late ? 'text-error' : item.closed ? 'text-on-surface-variant' : ''
            }`}
          >
            <VisuallyHidden>{late ? `${t('cvRow.overdue')}: ` : ''}</VisuallyHidden>
            {item.closed ? t('cvRow.closed') : relative(item.dueAt, now)}
          </span>
        )}
        <span className="text-body-s text-on-surface-variant tabular-nums">
          {label(item.dueAt, now, { dated: item.ended })}
        </span>
      </span>
    </button>
  )
}
