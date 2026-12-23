import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { KIND_ICON, kindOf } from '../activities/kinds'
import { cmRef } from '../activities/refs'
import type { CvItem } from '../api/useCvCourses'
import type { CvSignup } from '../api/useCvForums'
import { Icon } from '../components/Icon'
import { WavyProgress } from '../components/WavyProgress'
import { useDueLabel, useRelativeDue } from '../i18n/due'
import { campusDate, capital, daysBetween } from '../i18n/format'
import { hhmm } from '../timetable/dates'
import { useTimetableText } from '../timetable/hooks'
import {
  KIND_ICON as CLASS_ICON,
  classKind,
  isOnline,
  phaseOf,
  type Cls,
  type Now,
} from '../timetable/model'
import { useWorkspace } from '../workspace/context'
import { useClassLine } from './classes'
import type { CvDue } from './due'

/** Names shown in "New since your last visit" before "and N more". */
const NEW_NAMES = 3

/**
 * "What does this course want from me now" (`courses-ux/02` §2.4): its next class (live while it
 * is on), open sign-ups (on the phone), the soonest thing due, and what's new since the last visit (names that open). A line with
 * nothing to say is left out; with nothing at all, so is the card.
 */
export function UpNext({
  classes,
  extraClasses = 0,
  signups = [],
  due,
  fresh,
  lastVisitAt = null,
  now,
  campusNow,
  onShowNew,
}: {
  classes: Cls[]
  /** More classes after the next one (the narrow layout has no Next classes card). */
  extraClasses?: number
  /** Open sign-ups not answered yet, where the sign-ups themselves are far down the page. */
  signups?: CvSignup[]
  due: CvDue | null
  fresh: CvItem[]
  /** The visit before this one: "3 new since Tuesday". */
  lastVisitAt?: number | null
  now: number
  campusNow: Now
  onShowNew: () => void
}) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const classLine = useClassLine()
  const dueLabel = useDueLabel()
  const relative = useRelativeDue()
  const text = useTimetableText()
  const sinceDay = useSinceDay()
  const next = classes[0] ?? null
  const shownClasses = next ? classes.slice(0, 1 + extraClasses) : []
  if (!next && !due && fresh.length === 0 && signups.length === 0) return null
  const live = next && phaseOf(next, campusNow) === 'now'
  const late = due !== null && due.dueAt < now
  return (
    <section
      aria-labelledby="up-next"
      className="flex flex-col gap-1 rounded-lg-inc bg-surface-container p-2"
    >
      <h2 id="up-next" className="m-0 px-3 pt-2 pb-1 text-title-s text-on-surface-variant">
        {t('course.upNext')}
      </h2>
      {shownClasses.map((c, index) =>
        index === 0 && live ? (
          <Link
            key={c.key}
            to={`/today?day=${c.date}`}
            className="cp-state flex flex-col gap-2 rounded-lg px-3 py-2.5"
          >
            <span className="flex items-center gap-3 text-body-l">
              <Icon name={CLASS_ICON[classKind(c)]} size={20} className="text-live" />
              {t(c.o.room ? 'upNext.classNow' : 'upNext.classNowNoRoom', {
                kind: text.kinds(c.o.kinds),
                end: hhmm(c.end),
                room: c.o.room && isOnline(c.o.room) ? t('timetable.online') : (c.o.room ?? ''),
              })}
            </span>
            <WavyProgress
              value={(campusNow.minutes - c.start) / Math.max(1, c.end - c.start)}
              label={t('today.card.progress')}
              valueText={t('today.card.leftSpoken', {
                left: text.duration(c.end - campusNow.minutes),
              })}
              color="var(--color-live)"
              track="var(--color-surface-container-highest)"
            />
          </Link>
        ) : (
          <Link
            key={c.key}
            to={`/today?day=${c.date}`}
            className="cp-state flex items-center gap-3 rounded-lg px-3 py-2.5 text-body-l"
          >
            <Icon
              name={CLASS_ICON[classKind(c)]}
              size={20}
              className="flex-none text-on-surface-variant"
            />
            <span className="min-w-0 flex-1 truncate">{classLine(c, campusNow)}</span>
          </Link>
        ),
      )}
      {signups.map((signup) => (
        <button
          key={signup.cmid}
          type="button"
          className="cp-state flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body-l"
          data-panel-origin={cmRef(signup.cmid)}
          onClick={(event) => ws.open(cmRef(signup.cmid), event.currentTarget)}
        >
          <Icon
            name={KIND_ICON[signup.kind === 'group' ? 'choicegroup' : 'choice']}
            size={20}
            className="flex-none text-live"
          />
          <span className="min-w-0 flex-1 text-live">
            {signup.closesAt
              ? t('upNext.signupCloses', {
                  name: signup.name,
                  when: dueLabel(Date.parse(signup.closesAt), now, { inside: true }),
                })
              : t('upNext.signup', { name: signup.name })}
          </span>
        </button>
      ))}
      {due && (
        <button
          type="button"
          className="cp-state flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body-l"
          data-panel-origin={due.ref ?? undefined}
          onClick={(event) => due.ref && ws.open(due.ref, event.currentTarget)}
        >
          <Icon
            name={KIND_ICON[kindOf(due.deadline.module)]}
            size={20}
            className={`flex-none ${late ? 'text-error' : 'text-on-surface-variant'}`}
          />
          <span className={`min-w-0 flex-1 ${late ? 'text-error' : ''}`}>
            {t(late ? 'upNext.late' : 'upNext.due', {
              name: due.title,
              when: late ? relative(due.dueAt, now) : dueLabel(due.dueAt, now, { inside: true }),
            })}
          </span>
        </button>
      )}
      {fresh.length > 0 && (
        <div className="flex items-start gap-3 rounded-lg px-3 py-2.5 text-body-l">
          <span
            aria-hidden="true"
            className="mt-2 ml-1.5 size-2 flex-none rounded-full bg-primary"
          />
          <p className="m-0 min-w-0 flex-1">
            <button type="button" className="cp-link font-medium" onClick={onShowNew}>
              {lastVisitAt
                ? t('upNext.newSince', { count: fresh.length, day: sinceDay(lastVisitAt, now) })
                : t('upNext.new', { count: fresh.length })}
            </button>{' '}
            {fresh.slice(0, NEW_NAMES).map((item, index) => (
              <span key={item.cmid}>
                {index > 0 && ', '}
                {item.modName === 'label' ? (
                  <span>{item.name}</span>
                ) : (
                  <button
                    type="button"
                    className="cp-link text-primary underline-offset-2 hover:underline"
                    data-panel-origin={cmRef(item.cmid)}
                    onClick={(event) => ws.open(cmRef(item.cmid), event.currentTarget)}
                  >
                    {item.name}
                  </button>
                )}
              </span>
            ))}
            {fresh.length > NEW_NAMES &&
              ` ${t('upNext.andMore', { count: fresh.length - NEW_NAMES })}`}
          </p>
        </div>
      )}
    </section>
  )
}

/** The last visit's day, for "new since …": "today", "yesterday", "Tuesday" within the week,
 * else "Tue 1 Dec". */
function useSinceDay() {
  const { t } = useTranslation()
  const text = useTimetableText()
  return (at: number, now: number) => {
    const day = campusDate(at)
    const days = daysBetween(day, campusDate(now))
    if (days <= 0) return t('upNext.sinceToday')
    if (days === 1) return t('upNext.sinceYesterday')
    if (days < 7) return text.weekday(day)
    return text.shortDate(day)
  }
}

/** The side column's Next classes card: the course's next three classes (Up next has one on now). */
export function NextClasses({ classes, campusNow }: { classes: Cls[]; campusNow: Now }) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const next = classes.filter((c) => phaseOf(c, campusNow) !== 'now')
  if (next.length === 0) return null
  return (
    <section aria-labelledby="next-classes" className="flex flex-col">
      <h2 id="next-classes" className="cp-section-title">
        {t('course.nextClasses')}
      </h2>
      <ul className="cp-list">
        {next.slice(0, 3).map((c) => {
          const day = text.relativeDay(c.date, campusNow.date)
          return (
            <li key={c.key}>
              <Link to={`/today?day=${c.date}`} className="cp-item cp-state">
                <span className="cp-item-lead">
                  <Icon name={CLASS_ICON[classKind(c)]} />
                </span>
                <span className="cp-item-body">
                  <span className="text-body-l">
                    {`${capital(day)} `}
                    <span className="tabular-nums">{hhmm(c.start)}</span>
                  </span>
                  <span className="text-body-m text-on-surface-variant">
                    {t('timetable.kindAt', {
                      kind: text.kinds(c.o.kinds),
                      place: text.place(c.o.room),
                    })}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
