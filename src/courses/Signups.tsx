import { useTranslation } from 'react-i18next'
import { CourseAvatar } from '../activities/CourseAvatar'
import { useCourseLooks } from '../activities/courseLook'
import { KIND_ICON } from '../activities/kinds'
import { cmRef } from '../activities/refs'
import { useCvSignups, type CvSignup } from '../api/useCvForums'
import { Icon } from '../components/Icon'
import { useDueLabel } from '../i18n/due'
import { useMinute } from '../i18n/format'
import { useWorkspace } from '../workspace/context'
import { RemindToggle } from '../activities/RemindMe'
import { stateOf } from './signupState'

const DAY = 86_400_000

/** Opens later and not answered: the row gets "Remind me". */
const later = (signup: CvSignup, state: CvSignup['state']) =>
  state === 'notOpen' && !signup.chosen.length

/** The sign-ups open now or opening within `days`, open ones first (soonest to close). */
function useShown(courseId: number | null, days: number, enabled: boolean) {
  const now = useMinute()
  const signups = useCvSignups(courseId, enabled)
  const shown = (signups.data?.items ?? [])
    .map((signup) => ({ signup, state: stateOf(signup, now) }))
    .filter(
      ({ signup, state }) =>
        state === 'open' ||
        (state === 'notOpen' && signup.opensAt && Date.parse(signup.opensAt) - now < days * DAY),
    )
    .sort((a, b) =>
      a.state !== b.state
        ? a.state === 'open'
          ? -1
          : 1
        : a.state === 'open'
          ? (a.signup.closesAt ? Date.parse(a.signup.closesAt) : Infinity) -
            (b.signup.closesAt ? Date.parse(b.signup.closesAt) : Infinity)
          : Date.parse(a.signup.opensAt ?? '') - Date.parse(b.signup.opensAt ?? ''),
    )
  return { shown, now }
}

/** "Open now, closes Fri, 10:00", "Opens tomorrow, 10:00", "You're in Tue 14:00–16:00". */
function useSignupLine() {
  const { t } = useTranslation()
  const dueLabel = useDueLabel()
  return (signup: CvSignup, state: CvSignup['state'], now: number) => {
    if (signup.chosen.length)
      return t(signup.kind === 'group' ? 'signups.youreIn' : 'signups.answered', {
        option: signup.chosen.join(', '),
      })
    if (state === 'notOpen' && signup.opensAt)
      return t('signups.opens', { when: dueLabel(Date.parse(signup.opensAt), now) })
    return signup.closesAt
      ? t('signups.openCloses', { when: dueLabel(Date.parse(signup.closesAt), now) })
      : t('signups.openNow')
  }
}

/**
 * Courses' sign-ups strip (`courses-ux/01`): a lab-slot or group sign-up (or a choice) open now or
 * opening within 7 days, in any course (they live mostly in "Consultare AC", where they'd be
 * buried). One row each; open ones with the live dot. Each opens its panel. Nothing to show: no
 * strip.
 */
export function SignupsStrip({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const looks = useCourseLooks()
  const line = useSignupLine()
  const { shown, now } = useShown(null, 7, enabled)
  if (shown.length === 0) return null
  return (
    <section
      aria-labelledby="signups-strip"
      className="mb-3 flex flex-col gap-0.5 rounded-xl-inc bg-surface-container p-2"
    >
      <h2 id="signups-strip" className="m-0 px-3 pt-2 pb-1 text-title-s text-on-surface-variant">
        {t('signups.title')}
      </h2>
      {shown.map(({ signup, state }) => (
        <div key={signup.cmid} className="flex items-center gap-1">
          <button
            type="button"
            data-panel-origin={cmRef(signup.cmid)}
            onClick={(event) => ws.open(cmRef(signup.cmid), event.currentTarget)}
            className="cp-state flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left"
          >
            <CourseAvatar
              look={looks({ id: signup.courseId, shortName: '', fullName: signup.courseName })}
              size={36}
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-body-l">{signup.name}</span>
              <span
                className={`flex items-center gap-2 text-body-m ${
                  state === 'open' && !signup.chosen.length
                    ? 'text-live'
                    : 'text-on-surface-variant'
                }`}
              >
                {state === 'open' && !signup.chosen.length && (
                  <span className="cp-live-dot" aria-hidden="true" />
                )}
                {signup.chosen.length > 0 && <Icon name="checkCircle" size={16} />}
                <span className="truncate">{line(signup, state, now)}</span>
              </span>
            </span>
            {/* The bell takes the row's end when it opens later. */}
            {!later(signup, state) && (
              <Icon name="chevronRight" className="flex-none text-on-surface-variant" />
            )}
          </button>
          {/* Opens later: "Remind me" right here, without opening the panel (api #100). */}
          {later(signup, state) && (
            <RemindToggle
              cmid={signup.cmid}
              kind="signupOpens"
              name={signup.name}
              watched={signup.watched}
            />
          )}
        </div>
      ))}
    </section>
  )
}

/**
 * A course's sign-ups (`courses-ux/02` §2.10): its lab-slot sign-ups and choices open now or
 * within 14 days, each with where it stands. Closed ones live only in the content.
 */
export function SignupsCard({ courseId, enabled }: { courseId: number; enabled: boolean }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const line = useSignupLine()
  const { shown, now } = useShown(courseId, 14, enabled)
  if (shown.length === 0) return null
  return (
    <section aria-labelledby={`signups-${courseId}`} className="flex flex-col">
      <h2 id={`signups-${courseId}`} className="cp-section-title">
        {t('signups.title')}
      </h2>
      <ul className="cp-list">
        {shown.map(({ signup, state }) => (
          <li key={signup.cmid} className="relative">
            <button
              type="button"
              data-panel-origin={cmRef(signup.cmid)}
              onClick={(event) => ws.open(cmRef(signup.cmid), event.currentTarget)}
              className={`cp-item cp-state text-left ${later(signup, state) ? 'pr-16' : ''}`}
            >
              <span className="cp-item-lead">
                <Icon name={KIND_ICON[signup.kind === 'group' ? 'choicegroup' : 'choice']} />
              </span>
              <span className="cp-item-body">
                <span className="text-body-l">{signup.name}</span>
                <span
                  className={`flex items-center gap-2 text-body-m ${
                    state === 'open' && !signup.chosen.length
                      ? 'text-live'
                      : 'text-on-surface-variant'
                  }`}
                >
                  {state === 'open' && !signup.chosen.length && (
                    <span className="cp-live-dot" aria-hidden="true" />
                  )}
                  {line(signup, state, now)}
                </span>
              </span>
            </button>
            {/* Over the row's end, on its surface: "Remind me" without opening the panel. */}
            {later(signup, state) && (
              <span className="absolute top-1/2 right-2 -translate-y-1/2">
                <RemindToggle
                  cmid={signup.cmid}
                  kind="signupOpens"
                  name={signup.name}
                  watched={signup.watched}
                />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
