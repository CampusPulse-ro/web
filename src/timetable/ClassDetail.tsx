import { useTranslation } from 'react-i18next'
import { capital } from '../i18n/format'
import { Icon } from '../components/Icon'
import { List, ListItem } from '../components/List'
import { RoomLocation } from '../components/RoomLocation'
import { SubjectAvatar } from '../components/Shape'
import type { Semester } from './api'
import { hhmm } from './dates'
import { useTimetableText } from './hooks'
import {
  classKind,
  KIND_ICON,
  phaseOf,
  shortOf,
  timeRange,
  weekOf,
  type Cls,
  type Now,
  type SubjectLook,
  isOnline,
} from './model'

/**
 * A class in detail: where it stands now, when, where the room is (building, floor, directions),
 * who teaches it, the timetable's note, and its course on Campus Virtual.
 */
export function ClassDetail({
  c,
  now,
  look,
  semester,
  headless = false,
}: {
  c: Cls
  now: Now
  look: SubjectLook | undefined
  semester: Semester | null | undefined
  /** The panel already shows the class as its header (a cell that grew into the panel). */
  headless?: boolean
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const phase = phaseOf(c, now)
  const week = weekOf(semester, c.date)
  const isLive = phase === 'now' || (phase === 'future' && c.date === now.date)
  const live =
    phase === 'now'
      ? t('timetable.detail.nowLeft', { left: text.duration(c.end - now.minutes) })
      : phase === 'past'
        ? c.date === now.date
          ? t('timetable.detail.endedAt', { time: hhmm(c.end) })
          : t('timetable.detail.wasOn', { day: text.longDate(c.date) })
        : c.date === now.date
          ? t('timetable.detail.startsIn', { left: text.duration(c.start - now.minutes) })
          : text.relativeDay(c.date, now.date)

  return (
    <div className="pt-1">
      {!headless && (
        <>
          <div className="flex items-center gap-3">
            <SubjectAvatar
              short={shortOf(c.o)}
              tone={look?.tone ?? 4}
              shape={look?.shape ?? 'circle'}
              size={52}
            />
            <div className="flex flex-wrap gap-1.5">
              <span className="cp-chip cp-chip--small">
                <Icon name={KIND_ICON[classKind(c)]} size={14} />
                {text.kinds(c.o.kinds)}
              </span>
              {c.o.optional && (
                <span className="cp-chip cp-chip--small">{t('timetable.detail.optional')}</span>
              )}
            </div>
          </div>
          <h2 className="m-0 mt-3 text-headline-s">{c.o.subject}</h2>
        </>
      )}
      <p
        className={`m-0 text-title-m first-letter:uppercase ${headless ? '' : 'mt-1'} ${
          isLive ? 'text-live' : 'text-on-surface-variant'
        }`}
      >
        {live}
      </p>

      <List className="mt-5">
        <ListItem
          icon="schedule"
          headline={<span className="tabular-nums">{timeRange(c)}</span>}
          supporting={
            week
              ? t('timetable.detail.dayAndWeek', { day: capital(text.longDate(c.date)), week })
              : capital(text.longDate(c.date))
          }
        />
        <ListItem
          icon="locationOn"
          headline={
            c.o.room ? (
              <span>
                {!isOnline(c.o.room) && `${t('timetable.detail.room')} `}
                <span className="font-semibold font-narrow">{c.o.room}</span>
              </span>
            ) : (
              t('timetable.noRoom')
            )
          }
          supporting={c.o.room ? <RoomLocation location={c.o.roomLocation} /> : undefined}
        />
        <ListItem
          icon="person"
          headline={c.o.teacher ?? t('timetable.detail.noTeacher')}
          supporting={c.o.teacher ? undefined : t('timetable.detail.noTeacherWhy')}
        />
        {c.o.note && <ListItem icon="info" headline={c.o.note} />}
        {c.o.campusVirtualUrl && (
          <ListItem
            icon="menuBook"
            href={c.o.campusVirtualUrl}
            headline={t('timetable.detail.campusVirtual')}
            supporting={t('timetable.detail.campusVirtualWhy')}
            trailing={<Icon name="openInNew" size={20} className="text-on-surface-variant" />}
          />
        )}
      </List>

      {c.o.optional && (
        <p className="m-0 mt-4 px-1 text-body-s text-on-surface-variant">
          {t('timetable.detail.chosen')}
        </p>
      )}
    </div>
  )
}
