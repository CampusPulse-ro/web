import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { waitingOffline } from '../../api/queryState'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import { watchActivity } from '../../api/useCvWatches'
import {
  finishQuizAttempt,
  quizProblemOf,
  refreshQuiz,
  startQuizAttempt,
  useCvQuiz,
  type CvQuiz,
  type CvQuizAttempt,
} from '../../api/useCvQuizzes'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { NothingSaved } from '../../components/LoadStates'
import { Modal, ModalActions } from '../../components/Modal'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { Skeleton } from '../../components/Skeleton'
import { useSnackbar } from '../../components/snackbarContext'
import { TextField } from '../../components/TextField'
import { useRelativeDue } from '../../i18n/due'
import { campusDate, useDateTimeFormat, useMinute } from '../../i18n/format'
import { useWorkspace } from '../../workspace/context'
import { HtmlContent } from '../assign/Intro'
import { CvLink } from '../CvLink'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'
import { cmRef } from '../refs'
import { turnedOff } from '../remind'
import { RemindSwitch } from '../RemindMe'
import { AttemptSurface } from './AttemptSurface'
import { saysHandIn } from './attemptApi'
import { handInFound, sessionOf, takeAttempt } from './keeping'
import { clearRunningQuiz, runningQuiz, takeResume } from './running'
import { QuizReview } from './QuizReview'
import type { AttemptSession } from './session'
import { SubmitDialog } from './SubmitDialog'
import { clock, num } from './time'
import { useFinalStep } from './useFinalStep'

type Mode =
  | { kind: 'overview' }
  | { kind: 'attempt'; session: AttemptSession }
  | { kind: 'review'; attemptId: number }

/**
 * A quiz in its panel (UX spec 06 §6.1): the facts (time limit, attempts, grade, password), the
 * rules in plain words, the teacher's text, then the attempt: on Campus Virtual and why (the
 * teacher's secure window, Safe Exam Browser, a question type the app doesn't draw), or Start /
 * Continue here; the student's attempts with their grades and reviews. Taking it and reviewing
 * it happen in the same panel (`AttemptSurface`, `QuizReview`).
 */
export function QuizView({
  cmid,
  frame,
  onAttempting,
}: {
  cmid: number
  frame: 'panel' | 'pane' | 'screen'
  /** While an attempt is on screen (its view takes the whole width). */
  onAttempting: (attempting: boolean) => void
}) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const [mode, setMode] = useState<Mode>(() => {
    // Ended while the student was elsewhere: how, first.
    const session = sessionOf(cmid)
    return session && !session.isRunning ? { kind: 'attempt', session } : { kind: 'overview' }
  })
  const attempting = mode.kind === 'attempt'
  const [elsewhere, setElsewhere] = useState(false)
  // Not while an attempt is open: the quiz would be read again when the window or the connection comes
  // back, and a read after the attempt's time ends it without its last answers.
  const quiz = useCvQuiz(cmid, !attempting)
  useEffect(() => {
    onAttempting(attempting)
  }, [attempting, onAttempting])

  // Continue can answer late on a slow Campus Virtual: by then the student may be in a review.
  const modeNow = useRef(mode)
  useEffect(() => {
    modeNow.current = mode
  }, [mode])

  // The way back from elsewhere (`RunningQuizChip`) goes once a fresh read shows no attempt running: not
  // a copy saved before it began.
  const runningNow = quiz.data?.attempts.some(
    (a) => a.state === 'inProgress' || a.state === 'overdue',
  )
  const fresh = quiz.isFetchedAfterMount && quiz.isSuccess && quiz.fetchStatus === 'idle'
  useEffect(() => {
    if (fresh && !runningNow && !sessionOf(cmid)) clearRunningQuiz(cmid)
  }, [fresh, runningNow, cmid])

  const begin = (session: AttemptSession) => {
    if (modeNow.current.kind !== 'overview') return
    setElsewhere(false)
    setMode({ kind: 'attempt', session })
    // The attempt takes the room it needs (§6.4): the panel maximised on desktop.
    if (frame === 'panel') ws.maximise(cmRef(cmid))
  }

  if (waitingOffline(quiz)) return <NothingSaved />
  if (quiz.isPending)
    return (
      <div role="status" aria-label={t('quiz.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-32 rounded-xl" />
      </div>
    )
  const data = quiz.data
  if (!data)
    return (
      <CvNotice
        problem={cvProblemOf(quiz.error) ?? 'failed'}
        context="activity"
        onRetry={() => void quiz.refetch()}
        retrying={quiz.isFetching}
      />
    )

  if (mode.kind === 'attempt')
    return (
      <AttemptSurface
        quiz={data}
        session={mode.session}
        under={frame === 'screen'}
        onLeave={() => setMode({ kind: 'overview' })}
        onTakenOver={() => {
          setElsewhere(true)
          setMode({ kind: 'overview' })
        }}
        onReview={(attemptId) => setMode({ kind: 'review', attemptId })}
      />
    )
  if (mode.kind === 'review')
    return (
      <QuizReview
        cmid={cmid}
        attemptId={mode.attemptId}
        onBack={() => setMode({ kind: 'overview' })}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <SavedDataNotice query={quiz} />
      <Facts quiz={data} />
      <Rules quiz={data} />
      {data.introHtml && (
        <section aria-labelledby={`quiz-about-${cmid}`} className="flex flex-col gap-1">
          <h3 id={`quiz-about-${cmid}`} className="m-0 text-title-s text-on-surface-variant">
            {t('quiz.about')}
          </h3>
          <HtmlContent html={data.introHtml} />
        </section>
      )}
      {elsewhere && (
        <Banner tone="info" role="status">
          {t('quiz.otherTab')}
        </Banner>
      )}
      <AttemptCard quiz={data} onBegin={begin} />
      <Attempts quiz={data} onReview={(attemptId) => setMode({ kind: 'review', attemptId })} />
    </div>
  )
}

const used = (quiz: CvQuiz) => quiz.attempts.filter((a) => a.state !== 'inProgress').length

/** D's facts grid: time limit, attempts, grade, password (only what Moodle says). */
function Facts({ quiz }: { quiz: CvQuiz }) {
  const { t } = useTranslation()
  const rules = quiz.rules
  const facts = [
    rules.timeLimitSeconds !== null
      ? {
          label: t('quiz.facts.timeLimit'),
          value: rules.timeLimitSeconds
            ? t('quiz.minutes', { count: Math.round(rules.timeLimitSeconds / 60) })
            : t('quiz.facts.none'),
        }
      : null,
    rules.attemptsAllowed !== null
      ? {
          label: t('quiz.facts.attempts'),
          value: rules.attemptsAllowed
            ? t('quiz.attemptsUsed', { used: used(quiz), allowed: rules.attemptsAllowed })
            : t('quiz.attemptsUnlimited', { used: used(quiz) }),
        }
      : null,
    quiz.maxGrade !== null
      ? {
          label: t('quiz.facts.grade'),
          value: t('quiz.outOf', { max: num(quiz.maxGrade) }),
        }
      : null,
    rules.password
      ? { label: t('quiz.facts.password'), value: t('quiz.facts.passwordValue') }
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

/** The rules that apply, in plain words (§6.1). */
function Rules({ quiz }: { quiz: CvQuiz }) {
  const { t } = useTranslation()
  const rules = quiz.rules
  const minutes = rules.timeLimitSeconds ? Math.round(rules.timeLimitSeconds / 60) : 0
  const lines = [
    rules.attemptsAllowed === 1 ? t('quiz.rule.oneAttempt') : null,
    minutes ? t('quiz.rule.timed', { count: minutes }) : null,
    rules.password ? t('quiz.rule.password') : null,
    rules.sequential ? t('quiz.rule.sequential') : null,
    minutes && rules.overdue === 'autoSubmit' ? t('quiz.rule.autoSubmit') : null,
    minutes && rules.overdue === 'gracePeriod'
      ? t('quiz.rule.grace', { count: Math.max(1, Math.round((rules.graceSeconds ?? 0) / 60)) })
      : null,
    minutes && rules.overdue === 'autoAbandon' ? t('quiz.rule.autoAbandon') : null,
  ].filter((line): line is string => !!line)
  if (lines.length === 0) return null
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {lines.map((line) => (
        <li key={line} className="flex items-start gap-2 text-body-m">
          <Icon name="info" size={18} className="mt-0.5 flex-none text-on-surface-variant" />
          {line}
        </li>
      ))}
    </ul>
  )
}

/**
 * The attempt card (§6.1): Opens on Campus Virtual (and why), Start or Continue here, or why not
 * (not open yet, closed, Moodle's reasons).
 */
function AttemptCard({
  quiz,
  onBegin,
}: {
  quiz: CvQuiz
  onBegin: (session: AttemptSession) => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const now = useMinute()
  const relative = useRelativeDue()
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState<0 | 1 | 2>(0)
  const [busy, setBusy] = useState(false)
  const [continuing, setContinuing] = useState(false)
  const snack = useSnackbar()
  const running = quiz.attempts.find((a) => a.state === 'inProgress' || a.state === 'overdue')
  const opens = quiz.opensAt ? Date.parse(quiz.opensAt) : null
  const closes = quiz.closesAt ? Date.parse(quiz.closesAt) : null
  // An API from before #146, which doesn't send `attemptEnds`, could end an attempt without its last
  // answers: with it, an attempt is taken on Campus Virtual.
  const inApp = quiz.attemptMode === 'inApp' && quiz.attemptEnds === true
  const date = (at: number) => format.custom(at, dateTimeOptions)
  const later = quiz.state === 'notOpen' && opens !== null && opens > now

  // Less than a day before it opens, the reminder is on by itself, unless the student turned it
  // off for this quiz (§6.2).
  const watched = quiz.watched
  const soon = later && opens !== null && opens - now < 86_400_000
  useEffect(() => {
    if (!soon || watched !== false || turnedOff(quiz.cmid)) return
    watchActivity(quiz.cmid, 'quizOpens').catch(() => {
      // The switch shows it off; the student can try.
    })
  }, [soon, watched, quiz.cmid])

  const resume = async () => {
    // It never stopped in this tab: there it is.
    const here = sessionOf(quiz.cmid)
    if (here) return onBegin(here)
    setContinuing(true)
    try {
      const started = await startQuizAttempt(quiz.cmid, null, false)
      onBegin(takeAttempt(quiz, started.page))
    } catch (error) {
      // The password isn't kept any more: ask for it (it continues the attempt).
      if (quizProblemOf(error)?.type === 'campus-virtual-quiz-password-needed') setStarting(true)
      else {
        if (!saysHandIn(error)) snack(t('quiz.startFailed'))
        // It may have ended somewhere else, or be about to: the card says so then.
        refreshQuiz(quiz.cmid)
      }
    } finally {
      setContinuing(false)
    }
  }

  // Its time is up, or as good as: nothing is left but to hand it in, which doesn't wait for a tap. In its
  // grace period only the student submits.
  const handIn = running?.handIn === true && running.state === 'inProgress' && inApp
  const { cmid, name } = quiz
  const handInId = handIn ? running.id : null
  const endsAt = running?.endsAt ?? null
  // Once the quiz has closed, Moodle doesn't say it any more.
  const rule = quiz.rules.overdue ?? runningQuiz(cmid)?.rule ?? null
  useEffect(() => {
    if (handInId !== null) void handInFound({ cmid, name }, handInId, endsAt, rule)
  }, [handInId, cmid, name, endsAt, rule])

  // The running-quiz chip's tap: continue the attempt at once.
  const shouldResume = !!running && inApp && !handIn
  const resumeNow = useRef(resume)
  useEffect(() => {
    resumeNow.current = resume
  })
  useEffect(() => {
    if (shouldResume && takeResume(quiz.cmid)) void resumeNow.current()
  }, [shouldResume, quiz.cmid])

  const secure = quiz.restrictions?.secureWindow === true && quiz.restrictions.openBook !== true

  const startedAt = running?.startedAt ? Date.parse(running.startedAt) : null
  const startedToday = (at: number) => campusDate(at) === campusDate(now)

  let body
  if (handIn) {
    body = (
      <p role="status" className="m-0 text-body-m text-live">
        {t(rule === 'gracePeriod' ? 'quiz.timeUp.graceBegins' : 'quiz.timeUp.ending')}
      </p>
    )
  } else if (running?.handIn && inApp) {
    // The last seconds of the grace period: too late to go back in, but not to submit.
    const submit = async () => {
      setBusy(true)
      try {
        const how = { confirm: true, timeUp: false, answers: [], filesKept: [] }
        await finishQuizAttempt(cmid, running.id, how)
        clearRunningQuiz(cmid)
        setSubmitting(0)
      } catch {
        snack(t('quiz.submitFailed'))
        refreshQuiz(cmid)
      } finally {
        setBusy(false)
      }
    }
    body = (
      <>
        <p className="m-0 text-body-m text-live">{t('quiz.graceEnds')}</p>
        <Button icon="upload" className="self-start" onClick={() => setSubmitting(1)}>
          {t('quiz.submitAll')}
        </Button>
        <SubmitDialog
          step={submitting}
          onStep={setSubmitting}
          busy={busy}
          onSubmit={() => void submit()}
        />
      </>
    )
  } else if (running && inApp) {
    const limit = quiz.rules.timeLimitSeconds ? quiz.rules.timeLimitSeconds * 1000 : 0
    const left = limit && startedAt ? startedAt + limit - now : null
    body = (
      <>
        <p className="m-0 text-body-m text-live">
          {left !== null && left > 0
            ? t('quiz.continueLeft', { time: clock(left) })
            : startedAt
              ? startedToday(startedAt)
                ? t('quiz.inProgress', { time: format.time(startedAt) })
                : t('quiz.inProgressSince', { date: date(startedAt) })
              : t('quiz.inProgressNoTime')}
        </p>
        <Button
          icon="arrowForward"
          className="self-start"
          loading={continuing}
          onClick={() => void resume()}
        >
          {t('quiz.continue')}
        </Button>
      </>
    )
  } else if (running) {
    body = (
      <>
        <p className="m-0 text-body-m text-live">
          {startedAt
            ? startedToday(startedAt)
              ? t('quiz.inProgressCv', { time: format.time(startedAt) })
              : t('quiz.inProgressCvSince', { date: date(startedAt) })
            : t('quiz.inProgressCvNoTime')}
        </p>
        <CvLink href={quiz.cvUrl} variant="tonal" className="self-start" />
      </>
    )
  } else if (!inApp) {
    const why =
      quiz.reason === 'secureWindow'
        ? t('quiz.cv.secureWindow')
        : quiz.reason === 'safeExamBrowser'
          ? t('quiz.cv.seb')
          : quiz.reason === 'unsupportedTypes'
            ? t('quiz.cv.unsupported', {
                types: quiz.unsupportedTypes
                  .map((type) =>
                    type === 'ddimageortext' || type === 'ddmarker'
                      ? t(`quiz.qtype.${type}`)
                      : type,
                  )
                  .join(', '),
              })
            : t('quiz.cv.notInAppYet')
    body = (
      <>
        <p className="m-0 text-title-m">{t('quiz.cv.title')}</p>
        <p className="m-0 text-body-m text-on-surface-variant">{why}</p>
        {quiz.state === 'notOpen' && opens ? (
          <Button variant="tonal" icon="openInNew" className="self-start" disabled>
            {t('quiz.opensShort', { when: relative(opens, now) })}
          </Button>
        ) : quiz.state === 'open' ? (
          <CvLink href={quiz.cvUrl} variant="filled" className="self-start" />
        ) : null}
      </>
    )
  } else if (quiz.state === 'notOpen') {
    body = (
      <>
        <p className="m-0 text-body-m text-on-surface-variant">
          {opens ? t('quiz.opens', { date: date(opens) }) : t('quiz.notOpen')}
        </p>
        <Button icon="arrowForward" className="self-start" disabled>
          {t('quiz.start.button')}
        </Button>
      </>
    )
  } else if (quiz.state === 'closed') {
    body = (
      <p className="m-0 text-body-m text-on-surface-variant">
        {quiz.attempts.length === 0
          ? closes
            ? t('quiz.closedNever', { date: date(closes) })
            : t('quiz.closed')
          : closes
            ? t('quiz.closedOn', { date: date(closes) })
            : t('quiz.closed')}
      </p>
    )
  } else if (!quiz.canStart) {
    const allowed = quiz.rules.attemptsAllowed
    body = (
      <div className="flex flex-col gap-1">
        {allowed && used(quiz) >= allowed ? (
          <p className="m-0 text-body-m">
            {allowed === 1 ? t('quiz.usedOne') : t('quiz.usedAll', { count: allowed })}
          </p>
        ) : null}
        {quiz.preventReasons.map((reason) => (
          <p key={reason} className="m-0 text-body-m text-on-surface-variant">
            {reason}
          </p>
        ))}
      </div>
    )
  } else {
    body = (
      <>
        {closes && (
          <p className="m-0 text-body-m text-on-surface-variant">
            {t('quiz.closes', { date: date(closes) })}
          </p>
        )}
        {secure && (
          <p className="m-0 text-body-m text-on-surface-variant">{t('quiz.secure.card')}</p>
        )}
        <Button icon="arrowForward" className="self-start" onClick={() => setStarting(true)}>
          {t('quiz.start.button')}
        </Button>
      </>
    )
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
      {body}
      {later && (
        <RemindSwitch
          cmid={quiz.cmid}
          kind="quizOpens"
          watched={quiz.watched}
          opensAt={quiz.opensAt ? Date.parse(quiz.opensAt) : null}
          onOpen={() => refreshQuiz(quiz.cmid)}
          className="-mx-4 -mb-2"
        />
      )}
      <StartDialog
        quiz={quiz}
        open={starting}
        onClose={() => setStarting(false)}
        onStarted={onBegin}
      />
    </section>
  )
}

/**
 * Start (§6.4, L2; L3 for the last attempt): the timer, the attempts left, the last-writer warning,
 * the password when the quiz has one. `confirm` goes with the start (the API asks for it, #98).
 */
function StartDialog({
  quiz,
  open,
  onClose,
  onStarted,
}: {
  quiz: CvQuiz
  open: boolean
  onClose: () => void
  onStarted: (session: AttemptSession) => void
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const [step, setStep] = useState<1 | 2>(1)
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState(false)
  const [busy, setBusy] = useState(false)
  const allowed = quiz.rules.attemptsAllowed ?? 0
  const left = allowed ? allowed - used(quiz) : null
  const lastOne = left === 1
  const minutes = quiz.rules.timeLimitSeconds ? Math.round(quiz.rules.timeLimitSeconds / 60) : 0
  const running = quiz.attempts.some((a) => a.state === 'inProgress' || a.state === 'overdue')
  // What becomes of it when its time is up, and what the app can and can't do about that. A hidden tab
  // hands it in on time (measured in Chrome); one that is closed, or a computer asleep, does nothing.
  const { overdue, graceSeconds } = quiz.rules
  const atTheEnd =
    overdue === 'gracePeriod'
      ? t('quiz.start.endGrace', { count: Math.max(1, Math.round((graceSeconds ?? 0) / 60)) })
      : overdue === 'autoSubmit'
        ? t('quiz.start.endAuto')
        : overdue === 'autoAbandon'
          ? t('quiz.start.endAbandon')
          : null

  const close = () => {
    if (busy) return
    setStep(1)
    setWrong(false)
    setPassword('')
    onClose()
  }
  const start = async () => {
    setBusy(true)
    setWrong(false)
    try {
      const started = await startQuizAttempt(
        quiz.cmid,
        quiz.rules.password ? password : null,
        !running,
      )
      setBusy(false)
      setStep(1)
      setPassword('')
      onClose()
      onStarted(takeAttempt(quiz, started.page))
    } catch (error) {
      setBusy(false)
      const problem = quizProblemOf(error)
      if (problem?.type === 'campus-virtual-quiz-password-wrong') {
        setStep(1)
        setWrong(true)
      } else if (problem?.preventReasons.length) {
        snack(problem.preventReasons.join(' '))
      } else snack(t('quiz.startFailed'))
    }
  }
  const confirmStart = useFinalStep(open && step === 2, () => void start())

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        step === 1
          ? running
            ? t('quiz.start.continueTitle')
            : t('quiz.start.title')
          : lastOne
            ? allowed === 1
              ? t('quiz.start.onlyTitle')
              : t('quiz.start.lastTitle')
            : t('quiz.start.confirmTitle', { number: used(quiz) + 1 })
      }
      icon={step === 1 ? 'schedule' : 'warning'}
      variant="dialog"
      busy={busy}
    >
      {step === 1 ? (
        <div className="flex flex-col gap-3">
          {!running && minutes > 0 && (
            <p className="m-0 text-body-m">{t('quiz.start.timer', { count: minutes })}</p>
          )}
          {!running && minutes > 0 && atTheEnd && <p className="m-0 text-body-m">{atTheEnd}</p>}
          {!running && left !== null && (
            <p className="m-0 text-body-m">
              {left === 1
                ? allowed === 1
                  ? t('quiz.start.only')
                  : t('quiz.start.last')
                : t('quiz.start.left', { count: left })}
            </p>
          )}
          {quiz.restrictions?.secureWindow && !quiz.restrictions.openBook && (
            <p className="m-0 text-body-m">{t('quiz.start.secure')}</p>
          )}
          <p className="m-0 text-body-m text-on-surface-variant">{t('quiz.start.lastWriter')}</p>
          {quiz.rules.password && (
            <TextField
              label={t('quiz.password.label')}
              type="password"
              autoComplete="off"
              value={password}
              error={wrong ? t('quiz.password.wrong') : undefined}
              onChange={(event) => setPassword(event.target.value)}
              data-autofocus
            />
          )}
        </div>
      ) : (
        // Starting can't be undone (it counts as an attempt): a second confirmation, always.
        <p className="m-0 text-body-m">
          {lastOne
            ? allowed === 1
              ? t('quiz.start.onlyConfirm')
              : t('quiz.start.lastConfirm')
            : left !== null
              ? t('quiz.start.confirmLeft', { count: left })
              : t('quiz.start.confirmCounts')}
        </p>
      )}
      <ModalActions>
        {step === 1 ? (
          <>
            <Button
              variant="text"
              onClick={close}
              data-autofocus={quiz.rules.password ? undefined : true}
            >
              {t('quiz.start.cancel')}
            </Button>
            <Button
              loading={busy}
              disabled={quiz.rules.password && !password}
              onClick={() => (running ? void start() : setStep(2))}
            >
              {running ? t('quiz.start.go') : t('quiz.start.next')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="text" data-autofocus disabled={busy} onClick={() => setStep(1)}>
              {t('quiz.start.back')}
            </Button>
            <Button icon="arrowForward" loading={busy} onClick={confirmStart}>
              {t('quiz.start.go')}
            </Button>
          </>
        )}
      </ModalActions>
    </Modal>
  )
}

/** The student's attempts (§6.1): state, grade, Review (or when it opens, or that there's none). */
function Attempts({ quiz, onReview }: { quiz: CvQuiz; onReview: (attemptId: number) => void }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const date = (at: string) => format.custom(Date.parse(at), dateTimeOptions)
  const line = (attempt: CvQuizAttempt) =>
    attempt.state === 'finished'
      ? attempt.finishedAt
        ? t('quiz.attempt.finished', { date: date(attempt.finishedAt) })
        : t('quiz.attempt.finishedNoDate')
      : attempt.state === 'abandoned'
        ? t('quiz.attempt.abandoned')
        : attempt.startedAt
          ? t('quiz.attempt.inProgress', { date: date(attempt.startedAt) })
          : t('quiz.attempt.inProgressNoDate')
  return (
    <section aria-labelledby={`quiz-attempts-${quiz.cmid}`} className="flex flex-col gap-2">
      <h3 id={`quiz-attempts-${quiz.cmid}`} className="cp-section-title m-0">
        {t('quiz.attempts')}
      </h3>
      {quiz.attempts.length === 0 ? (
        <p className="m-0 text-body-m text-on-surface-variant">{t('quiz.attempt.none')}</p>
      ) : (
        <ul className="cp-list m-0 list-none p-0">
          {quiz.attempts.map((attempt) => {
            const finished = attempt.state === 'finished'
            const review = finished && attempt.reviewAvailable !== false
            const content = (
              <>
                <span className="cp-item-body">
                  <span className="text-body-l">
                    {t('quiz.attempt.title', { number: attempt.number })}
                  </span>
                  <span className="text-body-m text-on-surface-variant">{line(attempt)}</span>
                  {finished && attempt.reviewAvailable === false && (
                    <span className="text-body-s text-on-surface-variant">
                      {attempt.reviewOpensAt
                        ? t('quiz.review.later', { date: date(attempt.reviewOpensAt) })
                        : t('quiz.review.none')}
                    </span>
                  )}
                </span>
                <span className="cp-item-trail flex-row items-center gap-2">
                  {attempt.grade !== null && quiz.maxGrade !== null && (
                    <span className="text-title-m tabular-nums">
                      {t('quiz.gradeOf', {
                        grade: num(attempt.grade),
                        max: num(quiz.maxGrade),
                      })}
                    </span>
                  )}
                  {review && <Icon name="chevronRight" className="text-on-surface-variant" />}
                </span>
              </>
            )
            return (
              <li key={attempt.id}>
                {review ? (
                  <button
                    type="button"
                    className="cp-item cp-item--three cp-state w-full text-left"
                    aria-label={t('quiz.review.openAttempt', { number: attempt.number })}
                    onClick={() => onReview(attempt.id)}
                  >
                    {content}
                  </button>
                ) : (
                  <div className="cp-item cp-item--three">{content}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {quiz.bestGrade !== null && quiz.maxGrade !== null && quiz.attempts.length > 1 && (
        <p className="m-0 text-body-m">
          {t('quiz.best', {
            grade: num(quiz.bestGrade),
            max: num(quiz.maxGrade),
          })}
        </p>
      )}
      {quiz.overallFeedbackHtml && (
        <div className="rounded-lg bg-surface-container-high p-3">
          <HtmlContent html={quiz.overallFeedbackHtml} className="text-body-m" />
        </div>
      )}
    </section>
  )
}
