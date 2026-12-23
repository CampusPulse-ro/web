import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { fateOf } from '../../api/once'
import { useWaitMessage } from '../../auth/codeFlow'
import { waitingOffline } from '../../api/queryState'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  cvAttendanceKey,
  markAttendance,
  openAttendance,
  useCvAttendance,
  type CvAttendance,
  type CvAttendanceNotice,
  type CvAttendanceSession,
  type CvAttendanceSessions,
} from '../../api/useCvAttendance'
import { queryClient } from '../../api/queryClient'
import { useGradeFormat } from '../../courses/format'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { NothingSaved } from '../../components/LoadStates'
import { Modal, ModalActions } from '../../components/Modal'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { Skeleton } from '../../components/Skeleton'
import { useSnackbar } from '../../components/snackbarContext'
import { useDateTimeFormat } from '../../i18n/format'
import { CvLink } from '../CvLink'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'

/**
 * Attendance in its panel (api #106). First what reading changes nothing: the attendance grade.
 * Opening the sessions is a confirmed step, because Campus Virtual can mark the student present
 * on opening (as the Moodle app does). Then the sessions around now (6 hours back, 24 ahead: all
 * Campus Virtual shows an app), each with its status, or the statuses to mark it with (L2, a
 * password when the teacher set one), or why it can't be marked from here: CampusPulse marks
 * from its own server, so a session for the campus network only is marked on Campus Virtual.
 */
export function AttendanceView({ cmid }: { cmid: number }) {
  const { t } = useTranslation()
  const attendance = useCvAttendance(cmid)
  const [opened, setOpened] = useState<CvAttendanceSessions | null>(null)
  const [asking, setAsking] = useState(false)
  const [opening, setOpening] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const open = async () => {
    setOpening(true)
    setFailure(null)
    try {
      setOpened(await openAttendance(cmid))
      setAsking(false)
      // A mark made on opening changes the grade.
      void queryClient.invalidateQueries({ queryKey: cvAttendanceKey(cmid) })
    } catch (error) {
      setAsking(false)
      if (error instanceof ApiError && error.type === 'campus-virtual-attendance-unsupported')
        setUnsupported(true)
      else setFailure(t('attendance.openFailed'))
    } finally {
      setOpening(false)
    }
  }

  if (waitingOffline(attendance)) return <NothingSaved />
  if (attendance.isPending)
    return (
      <div role="status" aria-label={t('attendance.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-24 rounded-xl" />
      </div>
    )
  const data = attendance.data
  if (!data)
    return (
      <CvNotice
        problem={cvProblemOf(attendance.error) ?? 'failed'}
        context="activity"
        onRetry={() => void attendance.refetch()}
        retrying={attendance.isFetching}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <SavedDataNotice query={attendance} />
      <GradeCard attendance={data} />
      {opened ? (
        <Sessions
          cmid={cmid}
          cvUrl={data.cvUrl}
          opened={opened}
          onChange={(next) => {
            setOpened(next)
            void queryClient.invalidateQueries({ queryKey: cvAttendanceKey(cmid) })
          }}
        />
      ) : (
        <div className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
          <p className="m-0 text-body-m">
            {unsupported ? t('attendance.unsupported') : t('attendance.openIntro')}
          </p>
          {failure && (
            <Banner tone="error" role="alert">
              {failure}
            </Banner>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {!unsupported && (
              <Button icon="eventAvailable" loading={opening} onClick={() => setAsking(true)}>
                {t('attendance.open')}
              </Button>
            )}
            <CvLink href={data.cvUrl} variant={unsupported ? 'tonal' : 'text'} />
          </div>
        </div>
      )}

      <Modal
        open={asking}
        onClose={() => !opening && setAsking(false)}
        title={t('attendance.openConfirm.title')}
        description={t('attendance.openConfirm.body')}
        icon="eventAvailable"
        variant="dialog"
        busy={opening}
      >
        <ModalActions>
          <Button variant="text" data-autofocus disabled={opening} onClick={() => setAsking(false)}>
            {t('attendance.cancel')}
          </Button>
          <Button loading={opening} onClick={() => void open()}>
            {t('attendance.open')}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  )
}

/** The attendance grade, as the gradebook has it (reading it opens nothing). */
function GradeCard({ attendance }: { attendance: CvAttendance }) {
  const { t } = useTranslation()
  const format = useGradeFormat()
  const grade = attendance.grade ? format.grade(attendance.grade) : null
  const percent = attendance.grade ? format.percent(attendance.grade) : null
  return (
    <dl className="m-0 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl bg-surface-container p-4">
      <dt className="text-title-m">{t('attendance.grade')}</dt>
      <dd className="m-0 flex items-baseline gap-3">
        {grade ? (
          <>
            <span className="text-headline-s tabular-nums">{grade}</span>
            {percent && (
              <span className="text-body-m text-on-surface-variant tabular-nums">{percent}</span>
            )}
          </>
        ) : (
          <span className="text-body-m text-on-surface-variant">{t('attendance.noGrade')}</span>
        )}
      </dd>
    </dl>
  )
}

/** The summary, the sessions around now, and what Campus Virtual said about them. */
function Sessions({
  cmid,
  cvUrl,
  opened,
  onChange,
}: {
  cmid: number
  cvUrl: string
  opened: CvAttendanceSessions
  onChange: (next: CvAttendanceSessions) => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  return (
    <div className="flex flex-col gap-4">
      {opened.recordedWhileOpening && (
        <Banner tone="success" role="status">
          {t('attendance.recordedWhileOpening')}
        </Banner>
      )}
      <Summary opened={opened} />
      {opened.notices.map((notice) => (
        <Notice key={notice} notice={notice} />
      ))}
      <section aria-labelledby={titleId} className="flex flex-col gap-2">
        <h3 id={titleId} className="m-0 text-title-m">
          {t('attendance.sessions')}
        </h3>
        <p className="m-0 text-body-s text-on-surface-variant">{t('attendance.window')}</p>
        {opened.sessions.length === 0 ? (
          <p className="m-0 text-body-m text-on-surface-variant">{t('attendance.noSessions')}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {opened.sessions.map((session, index) => (
              <li key={session.id ?? `${session.time}-${index}`}>
                <SessionCard cmid={cmid} cvUrl={cvUrl} session={session} onChange={onChange} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** D's facts: the share of the sessions taken so far (the headline), points, the most possible. */
function Summary({ opened }: { opened: CvAttendanceSessions }) {
  const { t, i18n } = useTranslation()
  const summary = opened.summary
  const locale = i18n.resolvedLanguage === 'ro' ? 'ro-RO' : 'en-GB'
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)
  const percent = (value: number) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} %`
  const facts = [
    summary.takenPercentage !== null
      ? { label: t('attendance.summary.soFar'), value: percent(summary.takenPercentage) }
      : null,
    summary.takenSessions !== null
      ? {
          label: t('attendance.summary.taken'),
          value:
            summary.allSessions !== null
              ? t('attendance.summary.ofAll', {
                  taken: summary.takenSessions,
                  all: summary.allSessions,
                })
              : String(summary.takenSessions),
        }
      : null,
    summary.takenPoints !== null && summary.takenMaxPoints !== null
      ? {
          label: t('attendance.summary.points'),
          value: `${number(summary.takenPoints)} / ${number(summary.takenMaxPoints)}`,
        }
      : null,
    summary.maxPossiblePercentage !== null
      ? { label: t('attendance.summary.atMost'), value: percent(summary.maxPossiblePercentage) }
      : null,
  ].filter((fact): fact is { label: string; value: string } => fact !== null)
  if (facts.length === 0) return null
  return (
    <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-surface-container p-4 @min-[480px]:grid-cols-4">
      {facts.map((fact) => (
        <div key={fact.label} className="flex flex-col gap-0.5">
          <dt className="text-label-m text-on-surface-variant">{fact.label}</dt>
          <dd className="m-0 text-title-m tabular-nums">{fact.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Notice({ notice }: { notice: CvAttendanceNotice }) {
  const { t } = useTranslation()
  return (
    <p className="m-0 flex items-start gap-2 text-body-m text-on-surface-variant">
      <Icon name="info" size={18} className="mt-0.5 flex-none" />
      {t(`attendance.notice.${notice}`)}
    </p>
  )
}

/**
 * A session: its time and group, then its status; or the statuses to mark it with (and its
 * password), behind a confirmation that names the session and the status; or why CampusPulse
 * can't mark it (with Campus Virtual's link).
 */
function SessionCard({
  cmid,
  cvUrl,
  session,
  onChange,
}: {
  cmid: number
  cvUrl: string
  session: CvAttendanceSession
  onChange: (next: CvAttendanceSessions) => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  const name = useId()
  const titleId = useId()
  const [statusId, setStatusId] = useState<number | null>(null)
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Marked, but the sessions couldn't be read after it (`made`), or without an answer: only the
   * sessions, looked at again, say whether it was recorded. */
  const [unsure, setUnsure] = useState<'made' | 'unknown' | null>(null)
  const marking = session.marking
  // "Tue 8 Dec, 20:16–22:16" (campus time), or Campus Virtual's own words when it gave no times.
  const when = session.startsAt
    ? `${format.custom(Date.parse(session.startsAt), dateTimeOptions)}${
        session.endsAt ? `–${format.time(Date.parse(session.endsAt))}` : ''
      }`
    : session.time
  const status = marking?.statuses.find((item) => item.id === statusId) ?? null

  const lookAgain = async () => {
    setBusy(true)
    try {
      onChange(await openAttendance(cmid))
      setUnsure(null)
    } catch {
      snack(t('attendance.openFailed'))
    } finally {
      setBusy(false)
    }
  }

  const ask = () => {
    if (statusId === null) return setProblem(t('attendance.chooseStatus'))
    if (marking?.passwordRequired && !password.trim())
      return setProblem(t('attendance.needPassword'))
    setProblem(null)
    setConfirming(true)
  }

  const mark = async () => {
    if (session.id === null || statusId === null) return
    setBusy(true)
    try {
      const next = await markAttendance(
        cmid,
        session.id,
        statusId,
        marking?.passwordRequired ? password : null,
      )
      setConfirming(false)
      snack(t('attendance.marked', { status: status?.name ?? '' }))
      onChange(next)
    } catch (error) {
      setConfirming(false)
      const fate = fateOf(error)
      if (fate !== 'not') return setUnsure(fate)
      const body = (error instanceof ApiError ? error.body : null) as {
        reasons?: string[]
        inputProblems?: { kind?: string; name?: string }[]
      } | null
      setProblem(
        error instanceof ApiError && error.type === 'campus-virtual-write-refused'
          ? (body?.reasons?.join(' ') ?? t('attendance.refused'))
          : error instanceof ApiError && error.type === 'campus-virtual-invalid-input'
            ? body?.inputProblems?.some((item) => item.name === 'password')
              ? t('attendance.needPassword')
              : t('attendance.chooseStatus')
            : error instanceof ApiError && error.type === 'campus-virtual-not-allowed'
              ? t('attendance.notMarkable')
              : (waitMessage(error) ?? t('attendance.markFailed')),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl bg-surface-container p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 id={titleId} className="m-0 text-title-s tabular-nums">
          {when}
          {session.group && (
            <span className="ml-2 text-body-m font-normal text-on-surface-variant">
              {session.group}
            </span>
          )}
        </h4>
        {session.status && (
          <span className="cp-chip cp-chip--small bg-secondary-container text-on-secondary-container">
            <Icon name="check" size={14} />
            {session.status}
          </span>
        )}
      </div>

      {marking ? (
        <>
          <div role="radiogroup" aria-labelledby={titleId} className="flex flex-wrap gap-2">
            {marking.statuses.map((item) => {
              const on = statusId === item.id
              return (
                <label
                  key={item.id}
                  className={`cp-state relative inline-flex min-h-10 items-center rounded-full border px-4 text-label-l has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-secondary ${
                    on
                      ? 'border-transparent bg-secondary-container text-on-secondary-container'
                      : 'border-outline'
                  } ${busy ? '' : 'cursor-pointer'}`}
                >
                  <input
                    type="radio"
                    name={name}
                    checked={on}
                    disabled={busy}
                    onChange={() => {
                      setStatusId(item.id)
                      setProblem(null)
                    }}
                    className="absolute inset-0 m-0 cursor-[inherit] opacity-0"
                  />
                  {on && <Icon name="check" size={16} className="mr-1" />}
                  {item.name}
                </label>
              )
            })}
          </div>
          {marking.someHiddenByTime && (
            <p className="m-0 text-body-s text-on-surface-variant">
              {t('attendance.hiddenByTime')}
            </p>
          )}
          {marking.passwordRequired && (
            <label className="flex max-w-xs flex-col gap-1.5">
              <span className="text-label-l">{t('attendance.password')}</span>
              <input
                type="text"
                autoComplete="off"
                value={password}
                disabled={busy}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setProblem(null)
                }}
                className="cp-field"
              />
            </label>
          )}
          {marking.notices.map((notice) => (
            <Notice key={notice} notice={notice} />
          ))}
          {problem && (
            <p role="alert" className="m-0 flex items-start gap-1.5 text-body-m text-error">
              <Icon name="error" size={18} className="mt-0.5 flex-none" />
              {problem}
            </p>
          )}
          {unsure ? (
            <Banner
              tone="info"
              role="alert"
              action={
                <Button
                  variant="text"
                  size="sm"
                  icon="refresh"
                  loading={busy}
                  onClick={() => void lookAgain()}
                >
                  {t('attendance.lookAgain')}
                </Button>
              }
            >
              {unsure === 'made' ? t('attendance.recorded') : t('attendance.unsure')}
            </Banner>
          ) : (
            <Button icon="check" className="self-start" loading={busy} onClick={ask}>
              {t('attendance.mark')}
            </Button>
          )}
        </>
      ) : (
        !session.status && (
          <div className="flex flex-col gap-2">
            <p className="m-0 text-body-m text-on-surface-variant">{t('attendance.notHere')}</p>
            <CvLink href={cvUrl} className="-ml-3 self-start" />
          </div>
        )
      )}

      <Modal
        open={confirming}
        onClose={() => !busy && setConfirming(false)}
        title={t('attendance.markConfirm.title', { status: status?.name ?? '' })}
        description={t('attendance.markConfirm.body', { when })}
        icon="eventAvailable"
        variant="dialog"
        busy={busy}
      >
        <ModalActions>
          <Button
            variant="text"
            data-autofocus
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            {t('attendance.cancel')}
          </Button>
          <Button loading={busy} onClick={() => void mark()}>
            {t('attendance.mark')}
          </Button>
        </ModalActions>
      </Modal>
    </article>
  )
}
