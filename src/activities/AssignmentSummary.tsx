import { useTranslation } from 'react-i18next'
import { cvProblemOf, useCvAssignment } from '../api/useCampusVirtualActivities'
import { Icon } from '../components/Icon'
import { Skeleton } from '../components/Skeleton'
import { useBytes } from '../i18n/bytes'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import { CvNotice } from './CvNotice'
import { dateTimeOptions } from './dates'
import type { PanelInfo } from './info'
import { WhenRow } from './WhenRow'

type CvInfo = Extract<PanelInfo, { kind: 'cv' }>

/** "PDF", "PDF or ZIP", "PDF, DOCX or ZIP": an assignment's accepted types, from extensions. */
function useTypesText() {
  const { t } = useTranslation()
  return (types: string[]) => {
    const names = types.map((type) => type.replace(/^\./, '').toUpperCase())
    if (names.length === 0) return t('assign.anyType')
    if (names.length === 1) return t('assign.onlyTypes', { types: names[0] })
    return t('assign.onlyTypes', {
      types: t('assign.typesOr', { list: names.slice(0, -1).join(', '), last: names.at(-1) }),
    })
  }
}

/**
 * An assignment as Campus Virtual has it (`GET …/assignments`): `submission` is the card with
 * where the student's submission stands, the limits up front and the files Campus Virtual has;
 * `dates` adds the opening, cut-off and extension rows to the "When" list. Handing in from the
 * app comes next (`courses-ux/05`); until then the card links to the assignment there.
 */
export function AssignmentSummary({
  info,
  part = 'submission',
}: {
  info: CvInfo
  part?: 'submission' | 'dates'
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const bytes = useBytes()
  const typesText = useTypesText()
  const now = useMinute()
  const assignment = useCvAssignment(info.course?.id ?? null, info.cmid)
  const { rules, detail } = assignment
  const date = (value: string) => format.custom(Date.parse(value), dateTimeOptions)

  if (part === 'dates') {
    if (!rules) return null
    const due = rules.dueAt ? Date.parse(rules.dueAt) : null
    const cutoff = rules.cutoffAt ? Date.parse(rules.cutoffAt) : null
    const extension = detail?.submission.extensionDueAt ?? null
    return (
      <>
        {rules.opensAt && Date.parse(rules.opensAt) > now && (
          <WhenRow icon="event" date={date(rules.opensAt)} meaning={t('assign.when.opens')} />
        )}
        {cutoff !== null && (
          <WhenRow
            icon="lock"
            date={date(rules.cutoffAt ?? '')}
            tone={cutoff < now || (due !== null && due < now) ? 'error' : undefined}
            meaning={
              cutoff < now
                ? t('assign.when.cutoffPassed')
                : due !== null && due < now
                  ? t('assign.when.cutoffLate')
                  : t('assign.when.cutoff')
            }
          />
        )}
        {extension && (
          <WhenRow
            icon="eventAvailable"
            date={date(extension)}
            tone="primary"
            meaning={t('assign.when.extension')}
          />
        )}
      </>
    )
  }

  if (assignment.isPending)
    return (
      <div role="status" aria-label={t('activity.loading')}>
        <Skeleton className="h-36 rounded-xl" />
      </div>
    )
  if (!rules || !detail) {
    const problem = cvProblemOf(assignment.error)
    if (problem)
      return (
        <CvNotice
          problem={problem}
          context="activity"
          onRetry={() => void assignment.refetch()}
          retrying={assignment.isFetching}
        />
      )
    return (
      <p className="m-0 text-body-m text-on-surface-variant">
        {assignment.missing ? t('assign.notListed') : t('activity.notFound')}
      </p>
    )
  }

  const { submission, actions } = detail
  if (actions.reason === 'nothingToSubmit')
    return <p className="m-0 text-body-m text-on-surface-variant">{t('assign.nothingToSubmit')}</p>

  const status = submission.graded
    ? t('assign.status.graded')
    : submission.status === 'submitted'
      ? submission.modifiedAt
        ? t('assign.status.submittedOn', { date: date(submission.modifiedAt) })
        : t('assign.status.submitted')
      : submission.status === 'draft'
        ? t('assign.status.draft')
        : submission.status === 'reopened'
          ? t('assign.status.reopened')
          : t('assign.status.nothing')

  const files = rules.files
  const limits = [
    files &&
      (files.maxBytes > 0
        ? t('assign.limits', {
            files: t('assign.fileCount', { count: files.maxFiles }),
            size: bytes(files.maxBytes),
            types: typesText(files.types),
          })
        : t('assign.limitsNoSize', {
            files: t('assign.fileCount', { count: files.maxFiles }),
            types: typesText(files.types),
          })),
    rules.onlineText &&
      (rules.onlineText.wordLimit
        ? t('assign.onlineTextLimit', { count: rules.onlineText.wordLimit })
        : t('assign.onlineText')),
  ].filter(Boolean)
  const words = submission.text.trim() ? submission.text.trim().split(/\s+/).length : 0
  const due = rules.dueAt ? Date.parse(rules.dueAt) : null
  const late = actions.edit && due !== null && due < now

  return (
    <section
      aria-labelledby={`submission-${info.cmid}`}
      className="flex flex-col gap-3 rounded-xl bg-surface-container p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={`submission-${info.cmid}`} className="m-0 text-title-m">
          {t('assign.yourSubmission')}
        </h3>
        <span className="text-label-l text-on-surface-variant">{status}</span>
      </div>

      {limits.length > 0 && (
        <p className="m-0 text-body-m text-on-surface-variant">{limits.join('. ')}</p>
      )}
      {files?.unknownTypes && (
        <p className="m-0 text-body-m text-on-surface-variant">{t('assign.typesUnknown')}</p>
      )}

      {(submission.files.length > 0 || words > 0) && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t('assign.onCv')}>
          {submission.files.map((file) => (
            <li
              key={file.name}
              className="flex items-center gap-3 rounded-md bg-surface-container-high px-3 py-2"
            >
              <Icon name="description" size={20} className="text-on-surface-variant" />
              <span className="min-w-0 flex-1 truncate text-body-m">{file.name}</span>
              <span className="text-body-s text-on-surface-variant tabular-nums">
                {bytes(file.bytes)}
              </span>
            </li>
          ))}
          {words > 0 && (
            <li className="flex items-center gap-3 rounded-md bg-surface-container-high px-3 py-2">
              <Icon name="edit" size={20} className="text-on-surface-variant" />
              <span className="min-w-0 flex-1 text-body-m">
                {t('assign.textWords', { count: words })}
              </span>
            </li>
          )}
        </ul>
      )}

      {submission.extensionDueAt && (
        <p className="m-0 text-body-m text-primary">
          {t('assign.extension', { date: date(submission.extensionDueAt) })}
        </p>
      )}
      {late && rules.cutoffAt && (
        <p className="m-0 text-body-m text-error">
          {t('assign.lateAccepted', { date: date(rules.cutoffAt) })}
        </p>
      )}
      {!actions.edit && actions.reason && (
        <p className="m-0 text-body-m">
          {actions.reason === 'notOpen' && rules.opensAt
            ? t('assign.reason.notOpenOn', { date: date(rules.opensAt) })
            : t(`assign.reason.${actions.reason}`)}
        </p>
      )}
      {actions.edit && (
        <p className="m-0 text-body-m">
          {rules.drafts ? t('assign.draftsOn') : t('assign.noDrafts')}
        </p>
      )}
      {(actions.edit || actions.submitForGrading) && (
        <p className="m-0 text-body-s text-on-surface-variant">{t('assign.handInSoon')}</p>
      )}
    </section>
  )
}
