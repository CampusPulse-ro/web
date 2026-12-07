import { Icon, type IconName } from '../components/Icon'
import { SubjectAvatar } from '../components/Shape'
import { shapePath } from '../design/shapes'
import type { CourseLook } from './courseLook'

/**
 * A deadline's or activity's course mark: its subject's shape and colour (as in Week), a neutral
 * mark with its code for a course outside the timetable, or `icon` on a neutral circle for what
 * belongs to no course (the student's own deadlines).
 */
export function CourseAvatar({
  look,
  size = 40,
  past = false,
  icon = 'checklist',
  bare = false,
}: {
  look: CourseLook | null
  size?: number
  past?: boolean
  icon?: IconName
  /** Only the shape, without the code (a chip that names the course beside it). */
  bare?: boolean
}) {
  if (look && bare)
    return (
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="flex-none"
        style={{ width: size, height: size }}
      >
        <path
          d={shapePath(look.shape)}
          fill={
            past || look.tone === null
              ? 'var(--color-surface-container-highest)'
              : `var(--color-subject-${look.tone}-container)`
          }
        />
      </svg>
    )
  if (look)
    return (
      <SubjectAvatar
        short={look.short}
        tone={look.tone ?? 1}
        shape={look.shape}
        size={size}
        past={past || look.tone === null}
      />
    )
  return (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full bg-surface-container-highest text-on-surface-variant"
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} />
    </span>
  )
}
