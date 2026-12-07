import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { SubjectAvatar } from '../components/Shape'
import { hhmm } from './dates'
import { useClassLabel, useTimetableText } from './hooks'
import {
  classKind,
  KIND_ICON,
  phaseOf,
  shortOf,
  type Cls,
  type Now,
  type SubjectLook,
} from './model'

/** One class as a list row: the subject's shape, its name, kind and room; the times trailing. */
export function ClassRow({
  c,
  now,
  look,
  onOpen,
}: {
  c: Cls
  now: Now
  look: SubjectLook | undefined
  onOpen: (c: Cls, from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const label = useClassLabel()
  const phase = phaseOf(c, now)
  const past = phase === 'past'
  return (
    <button
      type="button"
      className={`cp-item cp-item--three cp-state ${past ? 'cp-item--past' : ''}`}
      aria-label={label(c, now)}
      onClick={(event) => onOpen(c, event.currentTarget)}
    >
      <SubjectAvatar
        short={shortOf(c.o)}
        tone={look?.tone ?? 4}
        shape={look?.shape ?? 'circle'}
        past={past}
      />
      <span className="cp-item-body">
        <span className={`line-clamp-2 text-body-l ${past ? 'text-on-surface-variant' : ''}`}>
          {c.o.subject}
        </span>
        <span className="flex items-center gap-1.5 truncate text-body-m text-on-surface-variant">
          <Icon name={KIND_ICON[classKind(c)]} size={16} />
          <span className="truncate">
            {c.o.room
              ? t('timetable.kindInRoom', { kind: text.kinds(c.o.kinds), room: c.o.room })
              : text.kinds(c.o.kinds)}
          </span>
        </span>
      </span>
      <span className="cp-item-trail">
        {phase === 'now' ? (
          <span className="cp-chip cp-chip--small bg-live-quiet font-bold text-on-live-quiet">
            {t('timetable.now')}
          </span>
        ) : (
          <span className={`text-title-m tabular-nums ${past ? 'text-on-surface-variant' : ''}`}>
            {hhmm(c.start)}
          </span>
        )}
        <span className="text-body-s text-on-surface-variant tabular-nums">
          {phase === 'now' ? t('timetable.until', { time: hhmm(c.end) }) : hhmm(c.end)}
        </span>
      </span>
    </button>
  )
}
