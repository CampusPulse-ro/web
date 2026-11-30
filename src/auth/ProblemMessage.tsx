import { useTranslation } from 'react-i18next'
import { useDateTimeFormat } from '../i18n/format'
import type { AuthProblem } from './types'

/** The sentence for a failed UPT sign-in or link, plus Microsoft's own message when it gave one. */
export function ProblemMessage({ problem }: { problem: AuthProblem }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const wait =
    problem.code === 'rate-limited' && problem.retryAt
      ? problem.retryIsHoursAway
        ? format.dateTime(problem.retryAt)
        : format.time(problem.retryAt)
      : null
  return (
    <>
      <span>
        {wait
          ? t('problems.rateLimitedUntil', { time: wait })
          : t(`signIn.problems.${problem.code}`)}
      </span>
      {problem.detail && (
        <span className="mt-1 block text-caption break-words text-ink-muted">{problem.detail}</span>
      )}
    </>
  )
}
