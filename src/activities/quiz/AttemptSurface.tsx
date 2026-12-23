import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { onlineManager } from '@tanstack/react-query'
import {
  quizProblemOf,
  type CvQuiz,
  type CvQuizFinish,
  type CvQuizPage,
  type CvQuizSummary,
} from '../../api/useCvQuizzes'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { DrawnCheck } from '../../components/DrawnCheck'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { Modal, ModalActions } from '../../components/Modal'
import { LoadingIndicator } from '../../components/Shape'
import { useSnackbar } from '../../components/snackbarContext'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { WavyProgress } from '../../components/WavyProgress'
import { fade, springs } from '../../design/motion'
import { useDateTimeFormat } from '../../i18n/format'
import { answered } from './answers'
import { clearRunningQuiz, countdown, markAttemptOnScreen, setRunningQuiz } from './running'
import { useSecureWindow } from './secureWindow'
import { STATE_LOOK } from './looks'
import { QuestionFrame } from './Question'
import { clock, num } from './time'
import { useAttempt, type AttemptState } from './useAttempt'

type View = 'questions' | 'summary' | 'result'

/**
 * Taking a quiz in the app (UX spec 06 §6.4): the timer on the server's clock, the save state, the
 * question map (free navigation) or Next only (sequential), the page's questions, and Finish:
 * the summary, a two-step confirmation, the result. At time-up it locks and asks Campus Virtual
 * to end it as the quiz's overdue rule says.
 */
export function AttemptSurface({
  quiz,
  start,
  onLeave,
  onReview,
  under = false,
}: {
  quiz: CvQuiz
  start: CvQuizPage
  onLeave: () => void
  onReview: (attemptId: number) => void
  /** On the phone's screen: its app bar stays on top, so the attempt's header sticks under it. */
  under?: boolean
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const state = useAttempt(quiz.cmid, start)
  const { attempt } = state
  const [view, setView] = useState<View>('questions')
  const [summary, setSummary] = useState<CvQuizSummary | null>(null)
  const [result, setResult] = useState<CvQuizFinish | null>(null)
  const [busySlot, setBusySlot] = useState<number | null>(null)
  const [direction, setDirection] = useState(1)
  const [confirmMove, setConfirmMove] = useState(false)
  const [dontAsk, setDontAsk] = useState(false)
  const [finishing, setFinishing] = useState<0 | 1 | 2>(0)
  const [busy, setBusy] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  const [timeUpState, setTimeUp] = useState<'auto' | 'grace' | 'abandon' | 'offline' | null>(null)

  // The teacher's secure window (every UPT quiz), unless the server's open-book mode lifts it:
  // Moodle's rules inside this view only. The rest of the app stays open.
  const secure = quiz.restrictions?.secureWindow === true && quiz.restrictions.openBook !== true
  const guard = useSecureWindow(secure)

  const now = useServerNow(state.offset)
  const endsAt =
    attempt.state === 'overdue' && attempt.graceEndsAt
      ? Date.parse(attempt.graceEndsAt)
      : attempt.endsAt
        ? Date.parse(attempt.endsAt)
        : null
  const left = endsAt !== null ? endsAt - now : null
  // Handed in: the timer, the save line and the time-up banners have nothing left to say.
  const ended = result !== null
  /** What is left is a limit of its own (the grace period too), not just when the quiz closes. */
  const timed = attempt.timed || attempt.state === 'overdue'
  const showTimer = !ended && countdown(left, timed) !== null
  // The wave measures what it counts down: the time limit, then the grace period.
  const span = attempt.state === 'overdue' ? quiz.rules.graceSeconds : quiz.rules.timeLimitSeconds
  const limit = span ? span * 1000 : null
  // The grace period ran out too: Campus Virtual won't take it any more.
  const graceOver = !ended && attempt.state === 'overdue' && left !== null && left <= 0
  const timeUp = graceOver ? 'abandon' : timeUpState
  const locked = timeUp !== null || attempt.state !== 'inProgress' || ended

  // The way back from elsewhere in the app (`RunningQuizChip`): kept while the attempt runs,
  // cleared once it's handed in or over. Leaving this view doesn't end the attempt.
  const running = attempt.state === 'inProgress' || attempt.state === 'overdue'
  const localEndsAt = endsAt !== null ? endsAt - state.offset : null
  useEffect(() => {
    if (running && !ended)
      setRunningQuiz({ cmid: quiz.cmid, name: quiz.name, endsAt: localEndsAt, timed })
    else clearRunningQuiz(quiz.cmid)
  }, [running, ended, quiz.cmid, quiz.name, localEndsAt, timed])
  useEffect(() => {
    markAttemptOnScreen(quiz.cmid, true)
    return () => markAttemptOnScreen(quiz.cmid, false)
  }, [quiz.cmid])

  // Summary for the map: read once, then after each page change.
  const readSummary = useCallback(async () => {
    try {
      setSummary(await state.summary())
    } catch {
      // The map shows what this page knows.
    }
  }, [state])
  const pageRef = useRef(state.page)
  useEffect(() => {
    if (summary && pageRef.current === state.page) return
    pageRef.current = state.page
    void readSummary()
  }, [state.page, summary, readSummary])

  // Time's up: lock, then end it as the quiz says (§6.4 "Time runs out").
  const endedRef = useRef(false)
  useEffect(() => {
    if (left === null || left > 0 || endedRef.current || attempt.state !== 'inProgress') return
    endedRef.current = true
    const end = async (tries: number): Promise<void> => {
      if (!onlineManager.isOnline()) {
        // Campus Virtual ends it by itself from what it last saved.
        setTimeUp('offline')
        return
      }
      try {
        const finished = await state.finish({ timeUp: true })
        if (finished.state === 'overdue') {
          setTimeUp('grace')
          endedRef.current = false
        } else if (finished.state === 'abandoned') setTimeUp('abandon')
        else {
          setTimeUp('auto')
          setResult(finished)
          setView('result')
        }
      } catch (error) {
        // A moment early by Moodle's clock: ask again shortly.
        if (quizProblemOf(error)?.refusal === 'timeNotUp' && tries < 5) {
          await new Promise((resolve) => window.setTimeout(resolve, 2000))
          return end(tries + 1)
        }
        setTimeUp('offline')
      }
    }
    void end(0)
  }, [left, attempt.state, state])

  const run = async (slot: number, action: () => Promise<void>) => {
    setBusySlot(slot)
    try {
      await action()
    } catch {
      snack(t('quiz.actionFailed'))
    } finally {
      setBusySlot(null)
    }
  }

  // After moving to another page, focus goes to its "Page n of m" line: read out, and the
  // keyboard carries on from the top of the new page.
  const pageLine = useRef<HTMLParagraphElement>(null)
  const focusPage = useRef(false)
  useEffect(() => {
    if (!focusPage.current) return
    focusPage.current = false
    pageLine.current?.focus()
  }, [state.page, view])

  const go = async (target: number) => {
    setDirection(target > state.page ? 1 : -1)
    try {
      await state.goTo(target)
      focusPage.current = true
      setView('questions')
    } catch {
      snack(t('quiz.pageFailed'))
    }
  }

  const moveOn = async () => {
    setConfirmMove(false)
    setDirection(1)
    try {
      await state.moveOn()
      focusPage.current = true
    } catch {
      snack(t('quiz.pageFailed'))
    }
  }

  const openSummary = async () => {
    setBusy(true)
    try {
      setSummary(await state.summary())
      setView('summary')
    } catch {
      snack(t('quiz.summaryFailed'))
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    setBusy(true)
    try {
      const finished = await state.finish({ timeUp: false })
      setFinishing(0)
      setResult(finished)
      setView('result')
    } catch {
      snack(t('quiz.submitFailed'))
    } finally {
      setBusy(false)
    }
  }

  const sequential = attempt.sequential
  const last = state.nextPage === null
  const unanswered = summary?.notAnswered ?? 0

  return (
    <div
      className={`@container flex flex-col gap-4 ${secure ? 'cp-secure-attempt' : ''}`}
      data-secure-attempt={secure || undefined}
      {...guard}
    >
      {secure && !ended && (
        <p className="m-0 flex items-start gap-2 text-body-s text-on-surface-variant">
          <Icon name="lock" size={18} className="mt-px flex-none" />
          {t('quiz.secure.line')}
        </p>
      )}
      <Header
        under={under}
        state={state}
        ended={ended}
        showTimer={showTimer}
        left={left}
        limit={limit}
        onLeave={onLeave}
      />
      {state.changedElsewhere && (
        <Banner
          tone="info"
          icon="history"
          dismissLabel={t('common.dismiss')}
          onDismiss={state.dismissChanged}
        >
          {t('quiz.changedElsewhere')}
        </Banner>
      )}
      {!ended && timeUp && timeUp !== 'auto' && (
        <Banner tone={timeUp === 'grace' ? 'info' : 'error'} icon="hourglassTop" role="alert">
          {timeUp === 'grace'
            ? t('quiz.timeUp.grace', { count: Math.round((quiz.rules.graceSeconds ?? 0) / 60) })
            : timeUp === 'abandon'
              ? t('quiz.timeUp.abandon')
              : t('quiz.timeUp.offline')}
        </Banner>
      )}

      {view === 'result' && result ? (
        <Result result={result} onLeave={onLeave} onReview={onReview} timeUp={timeUp === 'auto'} />
      ) : view === 'summary' && summary ? (
        <Summary
          summary={summary}
          sequential={sequential}
          grace={attempt.state === 'overdue'}
          onBack={() => setView('questions')}
          onOpen={(page) => void go(page)}
          onSubmit={() => setFinishing(1)}
        />
      ) : (
        <div
          className={`grid gap-6 ${sequential ? '' : '@min-[900px]:grid-cols-[220px_minmax(0,1fr)]'}`}
        >
          {!sequential && (
            <div className="hidden @min-[900px]:block">
              {/* Read after the questions are on screen, in room kept for it. */}
              {summary && (
                <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}>
                  <QuestionMap
                    state={state}
                    summary={summary}
                    onOpen={(page) => void go(page)}
                    onFinish={() => void openSummary()}
                    busy={busy}
                  />
                </m.div>
              )}
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-h-10 items-center gap-2">
              <p
                ref={pageLine}
                tabIndex={-1}
                className={`m-0 flex-1 text-label-l text-on-surface-variant outline-none ${under ? 'scroll-mt-40' : 'scroll-mt-28'}`}
              >
                {t('quiz.pageOf', { page: state.page + 1, count: attempt.pageCount })}
              </p>
              {/* Narrow: the map opens as a sheet (§6.4). */}
              {!sequential && summary && (
                <span className="@min-[900px]:hidden">
                  <IconButton
                    icon="gridView"
                    label={t('quiz.openMap')}
                    onClick={() => setMapOpen(true)}
                  />
                </span>
              )}
            </div>
            <div className="relative overflow-x-clip">
              <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                <m.div
                  key={state.page}
                  custom={direction}
                  variants={{
                    enter: (d: number) => ({ x: d * 48, opacity: 0 }),
                    center: { x: 0, opacity: 1 },
                    exit: (d: number) => ({ x: d * -48, opacity: 0 }),
                  }}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ x: springs.spatialDefault, opacity: springs.effectsDefault }}
                  className="flex flex-col gap-4"
                  aria-busy={state.loading || undefined}
                >
                  {state.questions.map((question) => (
                    <QuestionFrame
                      key={question.slot}
                      question={question}
                      draft={state.drafts.get(question.slot) ?? {}}
                      onDraft={(draft) => state.setDraft(question.slot, draft)}
                      locked={locked}
                      busy={busySlot === question.slot}
                      onFlag={(flagged) => void state.flag(question.slot, flagged)}
                      onCheck={() => void run(question.slot, () => state.check(question.slot))}
                      onTryAgain={() =>
                        void run(question.slot, () => state.tryAgain(question.slot))
                      }
                      onAttach={(keep, files) =>
                        void run(question.slot, () => state.attach(question.slot, keep, files))
                      }
                    />
                  ))}
                </m.div>
              </AnimatePresence>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {!sequential && state.page > 0 && (
                <Button
                  variant="text"
                  icon="arrowBack"
                  disabled={state.loading}
                  onClick={() => void go(state.page - 1)}
                >
                  {t('quiz.previous')}
                </Button>
              )}
              <span className="flex-1" />
              {state.loading && <LoadingIndicator size={32} />}
              {!last && attempt.state === 'inProgress' && (
                <Button
                  variant={sequential ? 'filled' : 'tonal'}
                  disabled={state.loading || locked}
                  onClick={() =>
                    sequential
                      ? dontAsk
                        ? void moveOn()
                        : setConfirmMove(true)
                      : void go(state.nextPage ?? state.page + 1)
                  }
                >
                  {t('quiz.next')}
                </Button>
              )}
              {(last || sequential || attempt.state === 'overdue') && (
                <Button
                  variant={last || attempt.state === 'overdue' ? 'filled' : 'text'}
                  loading={busy}
                  disabled={timeUp === 'abandon' || timeUp === 'offline'}
                  onClick={() => void openSummary()}
                >
                  {t('quiz.finish')}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <Modal open={mapOpen} onClose={() => setMapOpen(false)} title={t('quiz.map')} titleHidden>
        <QuestionMap
          state={state}
          summary={summary}
          onOpen={(page) => {
            setMapOpen(false)
            void go(page)
          }}
          onFinish={() => {
            setMapOpen(false)
            void openSummary()
          }}
          busy={busy}
        />
      </Modal>

      <Modal
        open={confirmMove}
        onClose={() => setConfirmMove(false)}
        title={t('quiz.sequential.title')}
        variant="dialog"
        icon="arrowForward"
      >
        <div className="flex flex-col gap-3">
          <p className="m-0 text-body-m text-on-surface-variant">
            {t('quiz.sequential.confirm', {
              number:
                state.questions.find((q) => q.type !== 'description')?.number ?? state.page + 1,
            })}
            {state.questions.some(
              (q) => q.input && !q.input.readOnly && !answered(q, state.drafts.get(q.slot) ?? {}),
            ) && ` ${t('quiz.sequential.unanswered')}`}
          </p>
          <label className="flex items-center gap-2 text-body-m">
            <input
              type="checkbox"
              checked={dontAsk}
              onChange={(event) => setDontAsk(event.target.checked)}
              className="size-4 accent-[var(--color-primary)]"
            />
            {t('quiz.sequential.dontAsk')}
          </label>
        </div>
        <ModalActions>
          <Button variant="text" data-autofocus onClick={() => setConfirmMove(false)}>
            {t('quiz.sequential.stay')}
          </Button>
          <Button onClick={() => void moveOn()}>{t('quiz.sequential.goOn')}</Button>
        </ModalActions>
      </Modal>

      <Modal
        open={finishing > 0}
        onClose={() => !busy && setFinishing(0)}
        title={finishing === 1 ? t('quiz.submit.title') : t('quiz.submit.finalTitle')}
        icon="upload"
        variant="dialog"
        busy={busy}
      >
        <p className="m-0 text-body-m text-on-surface-variant">
          {finishing === 1
            ? unanswered
              ? t('quiz.submit.unanswered', { count: unanswered })
              : t('quiz.submit.allAnswered')
            : t('quiz.submit.final')}
        </p>
        <ModalActions>
          {finishing === 1 ? (
            <>
              <Button variant="text" data-autofocus onClick={() => setFinishing(0)}>
                {t('quiz.submit.back')}
              </Button>
              <Button onClick={() => setFinishing(2)}>{t('quiz.submit.continue')}</Button>
            </>
          ) : (
            <>
              <Button variant="text" data-autofocus disabled={busy} onClick={() => setFinishing(1)}>
                {t('quiz.submit.backStep')}
              </Button>
              <Button icon="upload" loading={busy} onClick={() => void submit()}>
                {t('quiz.submit.submit')}
              </Button>
            </>
          )}
        </ModalActions>
      </Modal>
    </div>
  )
}

/** The device's clock moved onto the server's, ticking every second (or every 250 ms near the end). */
function useServerNow(offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() + offset), 1000)
    return () => window.clearInterval(timer)
  }, [offset])
  return now
}

function Header({
  state,
  ended,
  showTimer,
  left,
  limit,
  onLeave,
  under,
}: {
  state: AttemptState
  ended: boolean
  showTimer: boolean
  left: number | null
  limit: number | null
  onLeave: () => void
  under: boolean
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const [said, setSaid] = useState<{ text: string; urgent: boolean } | null>(null)
  const announced = useRef<{ five: boolean; one: boolean }>({ five: false, one: false })
  // Two announcements only (§6.8): 5 minutes left (polite), 1 minute left (assertive).
  useEffect(() => {
    if (!showTimer || left === null) return
    if (left <= 60_000 && !announced.current.one) {
      announced.current.one = true
      setSaid({ text: t('quiz.oneMinute'), urgent: true })
    } else if (left <= 300_000 && left > 60_000 && !announced.current.five) {
      announced.current.five = true
      setSaid({ text: t('quiz.fiveMinutes'), urgent: false })
    }
  }, [left, showTimer, t])
  const lastMinute = left !== null && left <= 60_000
  const save = state.save
  const saveText =
    save.kind === 'saving'
      ? t('quiz.saving')
      : save.kind === 'offline'
        ? t('quiz.offlineSave')
        : save.kind === 'failed'
          ? t('quiz.saveFailed')
          : state.dirty.size
            ? t('quiz.notSavedYet')
            : save.at
              ? t('quiz.saved', {
                  time: format.custom(save.at, {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  }),
                })
              : t('quiz.savedOnCv')
  return (
    <div
      className={`sticky z-[2] -mx-1 flex flex-col gap-2 rounded-xl bg-surface-container-high px-3 py-2 ${under ? 'top-16' : 'top-0'}`}
    >
      {said && <VisuallyHidden live={said.urgent ? 'assertive' : true}>{said.text}</VisuallyHidden>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <IconButton icon="close" label={t('quiz.leave')} onClick={onLeave} />
        <span className="min-w-0 flex-1 truncate text-title-m">
          {t('quiz.attempt.title', { number: state.attempt.number })}
        </span>
        {showTimer && left !== null && (
          <span
            className={`flex items-center gap-1.5 text-title-m tabular-nums ${lastMinute ? 'text-error' : 'text-live'}`}
          >
            {t('quiz.left', { time: clock(left) })}
          </span>
        )}
      </div>
      {showTimer && left !== null && limit && (
        <WavyProgress
          value={1 - left / limit}
          label={t('quiz.timeUsed')}
          valueText={t('quiz.left', { time: clock(left) })}
          color={lastMinute ? 'var(--color-error)' : 'var(--color-live)'}
          track="var(--color-surface-container-highest)"
        />
      )}
      <div className={`flex flex-wrap items-center gap-2 ${ended ? 'hidden' : ''}`}>
        <span
          role="status"
          className={`text-body-s ${save.kind === 'failed' ? 'text-error' : 'text-on-surface-variant'}`}
        >
          {saveText}
        </span>
        {save.kind === 'failed' && (
          <Button variant="text" size="sm" onClick={() => void state.flush()}>
            {t('saved.retry')}
          </Button>
        )}
      </div>
    </div>
  )
}

/** The questions as buttons (free navigation): number, answered, flagged, current (§6.4). */
function QuestionMap({
  state,
  summary,
  onOpen,
  onFinish,
  busy,
}: {
  state: AttemptState
  summary: CvQuizSummary | null
  onOpen: (page: number) => void
  onFinish: () => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const items = (summary?.questions ?? []).filter((q) => q.type !== 'description')
  if (items.length === 0) return null
  return (
    <nav aria-label={t('quiz.map')} className="flex flex-col gap-3">
      <p className="m-0 text-label-l text-on-surface-variant">{t('quiz.questions')}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const here = state.questions.find((q) => q.slot === item.slot)
          const isAnswered = here
            ? answered(here, state.drafts.get(here.slot) ?? {})
            : item.state !== 'notAnswered'
          const flagged = here ? here.flagged : item.flagged
          const current = item.page === state.page
          const name = [
            t('quiz.question', { number: item.number }),
            current ? t('quiz.mapCurrent') : null,
            flagged ? t('quiz.mapFlagged') : null,
            isAnswered ? t('quiz.mapAnswered') : t('quiz.state.notAnswered'),
          ]
            .filter(Boolean)
            .join(', ')
          return (
            <button
              key={item.slot}
              type="button"
              aria-label={name}
              aria-current={current ? 'step' : undefined}
              data-autofocus={current || undefined}
              disabled={item.blockedByPrevious}
              onClick={() => onOpen(item.page)}
              className={`cp-state relative flex h-10 min-w-10 items-center justify-center rounded-md px-2 text-label-l tabular-nums ${
                current
                  ? 'bg-primary text-on-primary'
                  : isAnswered
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'bg-surface-container-high text-on-surface'
              }`}
            >
              {item.number}
              {flagged && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 size-2.5 rounded-full bg-tertiary"
                />
              )}
            </button>
          )
        })}
      </div>
      <Button variant="tonal" loading={busy} className="self-start" onClick={onFinish}>
        {t('quiz.finish')}
      </Button>
    </nav>
  )
}

/** Before submitting: every question's state, what isn't answered or is flagged (§6.4 Finish). */
function Summary({
  summary,
  sequential,
  grace,
  onBack,
  onOpen,
  onSubmit,
}: {
  summary: CvQuizSummary
  sequential: boolean
  grace: boolean
  onBack: () => void
  onOpen: (page: number) => void
  onSubmit: () => void
}) {
  const { t } = useTranslation()
  const items = summary.questions.filter((q) => q.type !== 'description')
  return (
    <section aria-labelledby="quiz-summary" className="flex flex-col gap-4">
      <h3 id="quiz-summary" className="m-0 text-title-l">
        {t('quiz.summary.title')}
      </h3>
      <p className="m-0 text-body-m text-on-surface-variant">
        {[
          summary.notAnswered
            ? t('quiz.summary.notAnswered', { count: summary.notAnswered })
            : t('quiz.summary.allAnswered'),
          summary.flagged ? t('quiz.summary.flagged', { count: summary.flagged }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <ul className="cp-list m-0 list-none p-0">
        {items.map((item) => {
          const look = STATE_LOOK[item.state]
          const row = (
            <>
              <span className="cp-item-lead text-title-m tabular-nums">{item.number}</span>
              <span className="cp-item-body">
                <span className={`flex items-center gap-1.5 text-body-l ${look?.tone ?? ''}`}>
                  {t(`quiz.state.${item.state}`)}
                </span>
                {item.flagged && (
                  <span className="text-body-s text-tertiary">{t('quiz.mapFlagged')}</span>
                )}
              </span>
            </>
          )
          return (
            <li key={item.slot}>
              {sequential || grace ? (
                <div className="cp-item">{row}</div>
              ) : (
                <button
                  type="button"
                  className="cp-item cp-state w-full text-left"
                  aria-label={t('quiz.summary.open', { number: item.number })}
                  onClick={() => onOpen(item.page)}
                >
                  {row}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-3">
        {!grace && (
          <Button variant="text" icon="arrowBack" onClick={onBack}>
            {t('quiz.summary.back')}
          </Button>
        )}
        <Button icon="upload" onClick={onSubmit}>
          {t('quiz.submitAll')}
        </Button>
      </div>
    </section>
  )
}

/** After the finish: the grade with the drawn check, or when it comes; Review when it's open now. */
function Result({
  result,
  onLeave,
  onReview,
  timeUp,
}: {
  result: CvQuizFinish
  onLeave: () => void
  onReview: (attemptId: number) => void
  timeUp: boolean
}) {
  const { t } = useTranslation()
  const done = result.quiz.attempts.find((a) => a.id === result.attemptId)
  const essay = done?.grade === null
  return (
    <section
      role="status"
      className="flex flex-col items-start gap-4 rounded-xl bg-surface-container p-6"
    >
      {done?.grade !== null && done?.grade !== undefined ? (
        <>
          <DrawnCheck size={48} />
          <p className="m-0 text-headline-s tabular-nums">
            {t('quiz.gradeOf', {
              grade: num(done.grade),
              max: num(result.quiz.maxGrade ?? 0),
            })}
          </p>
          {timeUp && <p className="m-0 text-body-m">{t('quiz.timeUp.auto')}</p>}
        </>
      ) : (
        <>
          <DrawnCheck size={48} />
          <p className="m-0 text-body-l">
            {timeUp
              ? t('quiz.timeUp.auto')
              : essay
                ? t('quiz.result.pending')
                : t('quiz.result.submitted')}
          </p>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        {done?.reviewAvailable !== false && done && (
          <Button variant="tonal" icon="rateReview" onClick={() => onReview(done.id)}>
            {t('quiz.review.open')}
          </Button>
        )}
        <Button variant="text" onClick={onLeave}>
          {t('quiz.backToQuiz')}
        </Button>
      </div>
    </section>
  )
}
