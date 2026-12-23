import { useTranslation } from 'react-i18next'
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
      return t('signups.opens', {
        when: dueLabel(Date.parse(signup.opensAt), now, { inside: true }),
      })
    return signup.closesAt
      ? t('signups.openCloses', {
          when: dueLabel(Date.parse(signup.closesAt), now, { inside: true }),
        })
      : t('signups.openNow')
  }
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
                  opensAt={signup.opensAt ? Date.parse(signup.opensAt) : null}
                />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
