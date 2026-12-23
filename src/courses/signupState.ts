import { useCvSignups, type CvSignup } from '../api/useCvForums'
import { useMinute } from '../i18n/format'

/** Where a sign-up stands now (the list's state can be a minute old: its times decide). */
export function stateOf(signup: CvSignup, now: number): CvSignup['state'] {
  if (signup.state === 'closed') return 'closed'
  if (signup.opensAt && Date.parse(signup.opensAt) > now) return 'notOpen'
  if (signup.closesAt && Date.parse(signup.closesAt) <= now) return 'closed'
  return 'open'
}

/**
 * How many sign-ups a course has open now that the student hasn't answered ("2 sign-ups open" on
 * its card or row). From the same list as the strip, so no extra request.
 */
export const useOpenSignupCount = (courseId: number, enabled = true): number =>
  useOpenSignups(courseId, enabled).length

/** The same, themselves: the soonest to close first. */
export function useOpenSignups(courseId: number, enabled = true): CvSignup[] {
  const now = useMinute()
  const signups = useCvSignups(null, enabled)
  const closes = ({ closesAt }: CvSignup) => (closesAt ? Date.parse(closesAt) : Infinity)
  return (signups.data?.items ?? [])
    .filter(
      (signup) =>
        signup.courseId === courseId && !signup.chosen.length && stateOf(signup, now) === 'open',
    )
    .sort((a, b) => closes(a) - closes(b))
}
