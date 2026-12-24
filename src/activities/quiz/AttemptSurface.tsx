import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { CvQuiz, CvQuizFinish, CvQuizSummary } from '../../api/useCvQuizzes'
import { Banner } from '../../components/Banner'
import { focusArrival } from '../../components/arrival'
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
import { CvNotice } from '../CvNotice'
import { answered, inWords } from './answers'
import { CLOSING_MS, ClosingError } from './attemptApi'
import { countdown, markAttemptOnScreen } from './running'
import { useSecureWindow } from './secureWindow'
import { UnseenFilesError, type AttemptSession } from './session'
import { STATE_LOOK } from './looks'
import { SubmitDialog } from './SubmitDialog'
import { QuestionFrame } from './Question'
import { clock, num } from './time'
import { useAttempt, type AttemptView } from './useAttempt'

type View = 'questions' | 'summary' | 'result'

/**
 * Taking a quiz in the app (UX spec 06 §6.4): the timer on the server's clock, the save state, the
 * question map (free navigation) or Next only (sequential), the page's questions, and Finish:
 * the summary, a two-step confirmation, the result. At time-up it locks and asks Campus Virtual
 * to end it as the quiz's overdue rule says.
 */
export function AttemptSurface({
  quiz,
  session,
  onLeave,
  onTakenOver,
  onReview,
  under = false,
}: {
  quiz: CvQuiz
  session: AttemptSession
  onLeave: () => void
  /** Another tab goes on with it. */
  onTakenOver: () => void
  onReview: (attemptId: number) => void
  /** On the phone's screen: its app bar stays on top, so the attempt's header sticks under it. */
  under?: boolean
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const state = useAttempt(quiz.cmid, session)
  const { attempt, result, takenOver } = state
  const giveUp = useRef(onTakenOver)
  useEffect(() => {
    giveUp.current = onTakenOver
  })
  useEffect(() => {
    if (takenOver) giveUp.current()
  }, [takenOver])
  const [chosenView, setView] = useState<View>('questions')
  // However it ended (submitted here, by the time, on another device), its result shows.
  const view: View = result ? 'result' : chosenView
  const [summary, setSummary] = useState<CvQuizSummary | null>(null)
  const [busySlot, setBusySlot] = useState<number | null>(null)
  const [direction, setDirection] = useState(1)
  /** The page whose Next is being confirmed: when another one comes up behind the question, it's gone. */
  const [confirmMove, setConfirmMove] = useState<number | null>(null)
  const [dontAsk, setDontAsk] = useState(false)
  const [finishing, setFinishing] = useState<0 | 1 | 2>(0)
  const [busy, setBusy] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)

  // The teacher's secure window (every UPT quiz), unless the server's open-book mode lifts it:
  // Moodle's rules inside this view only. The rest of the app stays open.
  const secure = quiz.restrictions?.secureWindow === true && quiz.restrictions.openBook !== true
  const guard = useSecureWindow(secure)

  const now = useServerNow(state.offset)
  const { graceSeconds } = quiz.rules
  const graceMs = (graceSeconds ?? 0) * 1000
  /** The time is up, and what is left is to submit: Campus Virtual may not have been told yet. */
  const inGrace = attempt.state === 'overdue' || state.timeUp === 'grace'
  const attemptEnd = attempt.endsAt ? Date.parse(attempt.endsAt) : null
  const endsAt = !inGrace
    ? attemptEnd
    : attempt.graceEndsAt
      ? Date.parse(attempt.graceEndsAt)
      : attemptEnd && attemptEnd + graceMs
  const left = endsAt !== null ? endsAt - now : null
  /** Never more than the period is long: the clock runs a moment behind. */
  const graceLeft = Math.min(left ?? graceMs, graceMs || Infinity)
  // Handed in: the timer, the save line and the time-up banners have nothing left to say.
  const ended = result !== null
  /** What is left is a limit of its own (the grace period too), not just when the quiz closes. */
  const timed = attempt.timed || inGrace
  const showTimer = !ended && countdown(left, timed) !== null
  // The wave measures what it counts down: the time limit, then the grace period.
  const span = inGrace ? graceSeconds : quiz.rules.timeLimitSeconds
  const limit = span ? span * 1000 : null
  // A read can find the grace period begun before the clock here says so.
  const timeUp =
    attempt.state === 'overdue' &&
    (!state.timeUp || state.timeUp === 'ending' || state.timeUp === 'soon')
      ? 'grace'
      : state.timeUp
  /** The end can't go out yet. */
  const waitsFor = timeUp === 'offline' || timeUp === 'reconnect' || timeUp === 'signIn'
  const locked = timeUp !== null || attempt.state !== 'inProgress' || ended
  /** Only Submit is left in the grace period, and for a moment after it; while the end hands it in, or once
   * it's over, not even that. */
  const closed = timeUp !== null && timeUp !== 'grace' && timeUp !== 'graceEnds'

  // Leaving this view doesn't end the attempt (`keeping.ts`); while it is open the way back from
  // elsewhere in the app (`RunningQuizChip`) isn't needed.
  useEffect(() => {
    markAttemptOnScreen(quiz.cmid, true)
    return () => markAttemptOnScreen(quiz.cmid, false)
  }, [quiz.cmid])

  // Summary for the map: read once, then after each page change.
  const readSummary = useCallback(async () => {
    try {
      setSummary(await session.summary())
    } catch {
      // The map shows what this page knows.
    }
  }, [session])
  const pageRef = useRef(state.page)
  useEffect(() => {
    if (summary && pageRef.current === state.page) return
    pageRef.current = state.page
    void readSummary()
  }, [state.page, summary, readSummary])

  /** Says that something didn't work, unless how the attempt ended already shows. */
  const failed = (
    error: unknown,
    words: 'actionFailed' | 'pageFailed' | 'summaryFailed' | 'submitFailed',
  ) => {
    if (session.isRunning) snack(t(`quiz.${error instanceof ClosingError ? 'tooLate' : words}`))
  }

  const run = async (slot: number, action: () => Promise<void>) => {
    setBusySlot(slot)
    try {
      await action()
    } catch (error) {
      // An upload that the student stopped: they know.
      const stopped = error instanceof DOMException && error.name === 'AbortError'
      if (error instanceof UnseenFilesError)
        snack(t(error.isShown ? 'quiz.files.look' : 'quiz.files.notShown'))
      else if (!stopped) failed(error, 'actionFailed')
    } finally {
      setBusySlot(null)
    }
  }

  // After moving to another page, focus goes to its "Page n of m" line: read out, and the
  // keyboard carries on from the top of the new page.
  const pageLine = useRef<HTMLParagraphElement>(null)
  const focusPage = useRef(false)
  // Started or continued: "Start" and "Continue" are gone, and this is where the student is.
  useEffect(() => focusArrival(() => pageLine.current), [])
  // The time ran out, and only Submit is left, or nothing: the answer boxes let go of the focus.
  const timeLine = useRef<HTMLDivElement>(null)
  const locks = timeUp === 'grace' || timeUp === 'graceEnds' || timeUp === 'abandon'
  useEffect(() => {
    if (locks) focusArrival(() => timeLine.current)
  }, [locks])
  useEffect(() => {
    // From the summary the page changes first, and its line comes up after.
    if (!focusPage.current || !pageLine.current) return
    focusPage.current = false
    pageLine.current.focus()
  }, [state.page, view])

  const go = async (target: number) => {
    setDirection(target > state.page ? 1 : -1)
    focusPage.current = true
    try {
      await state.goTo(target)
      setView('questions')
    } catch (error) {
      focusPage.current = false
      failed(error, 'pageFailed')
    }
  }

  const moveOn = async (from: number) => {
    setConfirmMove(null)
    setDirection(1)
    focusPage.current = true
    try {
      await state.moveOn(from)
    } catch (error) {
      focusPage.current = false
      failed(error, 'pageFailed')
    }
  }

  const openSummary = async () => {
    setBusy(true)
    try {
      setSummary(await session.summary())
      setView('summary')
    } catch (error) {
      // Right before the grace period ends the summary can't be read any more, but Submit still counts.
      if (inGrace) setFinishing(1)
      else failed(error, 'summaryFailed')
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    setBusy(true)
    try {
      const submitted = await session.submit()
      setFinishing(0)
      // Answered somewhere else meanwhile: the student looks at it first (the banner says so).
      if (!submitted) setView('questions')
    } catch (error) {
      failed(error, 'submitFailed')
    } finally {
      setBusy(false)
    }
  }

  // Submit and Next wait for a file on its way, which would come too late after them.
  const uploading = !locked && state.uploading.size > 0 && (
    <Uploading count={[...state.uploading.values()].flat().length} onStop={session.stopUploads} />
  )

  const sequential = attempt.sequential
  const last = state.nextPage === null
  const refused = [...state.waiting]
    .filter(([, waiting]) => waiting.refused)
    .map(([slot]) => state.questions.get(slot)?.number ?? String(slot))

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
          onDismiss={session.dismissChanged}
        >
          {t('quiz.changedElsewhere')}
        </Banner>
      )}
      {!ended && timeUp && timeUp !== 'auto' && (
        <div ref={timeLine} tabIndex={-1} className="outline-none">
          <Banner
            tone={timeUp === 'abandon' || timeUp === 'offline' ? 'error' : 'info'}
            icon="hourglassTop"
            role="alert"
          >
            {timeUp === 'grace'
              ? t('quiz.timeUp.grace', {
                  count: Math.max(1, Math.ceil(graceLeft / 60_000)),
                })
              : timeUp === 'graceEnds'
                ? t('quiz.graceEnds')
                : t(`quiz.timeUp.${timeUp}`)}
            {waitsFor && attempt.overdue === 'gracePeriod' && ` ${t('quiz.timeUp.thenSubmit')}`}
          </Banner>
          {timeUp === 'reconnect' && (
            <CvNotice problem="reconnect" context="activity" className="mt-3" />
          )}
        </div>
      )}
      {!ended && <Again state={state} />}
      {!ended && <Unsent state={state} />}

      {view === 'result' && result ? (
        <Result
          result={result}
          state={state}
          onLeave={onLeave}
          onReview={onReview}
          timeUp={timeUp === 'auto'}
        />
      ) : view === 'summary' && summary ? (
        <Summary
          summary={summary}
          sequential={sequential}
          grace={attempt.state === 'overdue'}
          onBack={() => {
            focusPage.current = true
            setView('questions')
          }}
          onOpen={(page) => void go(page)}
          onSubmit={() => setFinishing(1)}
          closed={closed}
          uploading={uploading}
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
                    closed={closed}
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
                  {state.onPage.map((question) => (
                    <QuestionFrame
                      key={question.slot}
                      question={question}
                      draft={state.drafts.get(question.slot) ?? {}}
                      aside={state.aside.has(question.slot)}
                      refused={state.waiting.get(question.slot)?.refused === true}
                      onTakeBack={() => session.takeBack(question.slot)}
                      onDropAside={() => session.dropAside(question.slot)}
                      onDraft={(draft) => session.setDraft(question.slot, draft)}
                      locked={locked}
                      // Next has taken the page's answers along: nothing on it changes any more.
                      still={state.moving}
                      busy={busySlot === question.slot || state.uploading.has(question.slot)}
                      onFlag={(flagged) => void session.flag(question.slot, flagged)}
                      onCheck={() => void run(question.slot, () => session.check(question.slot))}
                      onTryAgain={() =>
                        void run(question.slot, () => session.tryAgain(question.slot))
                      }
                      onAttach={(keep, files) =>
                        void run(question.slot, () => session.attach(question.slot, keep, files))
                      }
                    />
                  ))}
                </m.div>
              </AnimatePresence>
            </div>
            {sequential && !last && uploading}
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
                  disabled={state.loading || locked || (sequential && !!uploading)}
                  onClick={() =>
                    sequential
                      ? dontAsk
                        ? void moveOn(state.page)
                        : setConfirmMove(state.page)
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
                  disabled={closed}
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
          closed={closed}
        />
      </Modal>

      <Modal
        open={confirmMove === state.page && !locked}
        onClose={() => setConfirmMove(null)}
        title={t('quiz.sequential.title')}
        variant="dialog"
        icon="arrowForward"
      >
        <div className="flex flex-col gap-3">
          <p className="m-0 text-body-m text-on-surface-variant">
            {t('quiz.sequential.confirm', {
              number: state.onPage.find((q) => q.type !== 'description')?.number ?? state.page + 1,
            })}
            {state.onPage.some(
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
          <Button variant="text" data-autofocus onClick={() => setConfirmMove(null)}>
            {t('quiz.sequential.stay')}
          </Button>
          <Button onClick={() => void moveOn(state.page)}>{t('quiz.sequential.goOn')}</Button>
        </ModalActions>
      </Modal>

      <SubmitDialog
        step={closed ? 0 : finishing}
        onStep={setFinishing}
        busy={busy}
        onSubmit={() => void submit()}
        first={
          summary
            ? summary.notAnswered > 0
              ? t('quiz.submit.unanswered', { count: summary.notAnswered })
              : t('quiz.submit.allAnswered')
            : t('quiz.submit.unknown')
        }
        refused={refused}
      />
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
  state: AttemptView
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
  // Once the time is up, the banner says what is going on.
  const closing = left !== null && left > 0 && left <= CLOSING_MS
  const saveText = closing
    ? t('quiz.lastSeconds')
    : save.kind === 'saving'
      ? t('quiz.saving')
      : save.kind === 'offline'
        ? t('quiz.offlineSave')
        : save.kind === 'failed'
          ? t('quiz.saveFailed')
          : state.waiting.size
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
      {/* There before its words are: one that arrives with them is often not read out. */}
      <VisuallyHidden live={said?.urgent ? 'assertive' : true}>
        {showTimer && said?.text}
      </VisuallyHidden>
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
      {/* Nothing is saved any more once the attempt ended or only Submit is left. */}
      <div
        className={`flex flex-wrap items-center gap-2 ${ended || state.attempt.state !== 'inProgress' ? 'hidden' : ''}`}
      >
        <span
          role="status"
          className={`text-body-s ${save.kind === 'failed' ? 'text-error' : 'text-on-surface-variant'}`}
        >
          {saveText}
        </span>
        {save.kind === 'failed' && (
          <Button variant="text" size="sm" onClick={() => void state.session.flush()}>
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
  closed,
}: {
  state: AttemptView
  summary: CvQuizSummary | null
  onOpen: (page: number) => void
  onFinish: () => void
  busy: boolean
  closed: boolean
}) {
  const { t } = useTranslation()
  const items = (summary?.questions ?? []).filter((q) => q.type !== 'description')
  if (items.length === 0) return null
  return (
    <nav aria-label={t('quiz.map')} className="flex flex-col gap-3">
      <p className="m-0 text-label-l text-on-surface-variant">{t('quiz.questions')}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const here = state.onPage.find((q) => q.slot === item.slot)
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
      <Button
        variant="tonal"
        loading={busy}
        disabled={closed}
        className="self-start"
        onClick={onFinish}
      >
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
  closed,
  uploading,
}: {
  summary: CvQuizSummary
  sequential: boolean
  grace: boolean
  onBack: () => void
  onOpen: (page: number) => void
  onSubmit: () => void
  closed: boolean
  /** What Submit waits for. */
  uploading: ReactNode
}) {
  const { t } = useTranslation()
  const items = summary.questions.filter((q) => q.type !== 'description')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => focusArrival(() => heading.current), [])
  return (
    <section aria-labelledby="quiz-summary" className="flex flex-col gap-4">
      <h3
        ref={heading}
        id="quiz-summary"
        tabIndex={-1}
        className="m-0 scroll-mt-28 text-title-l outline-none"
      >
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
                  aria-label={[
                    t('quiz.question', { number: item.number }),
                    t(`quiz.state.${item.state}`),
                    item.flagged ? t('quiz.mapFlagged') : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  onClick={() => onOpen(item.page)}
                >
                  {row}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {uploading}
      <div className="flex flex-wrap gap-3">
        {!grace && (
          <Button variant="text" icon="arrowBack" onClick={onBack}>
            {t('quiz.summary.back')}
          </Button>
        )}
        <Button icon="upload" disabled={closed || !!uploading} onClick={onSubmit}>
          {t('quiz.submitAll')}
        </Button>
      </div>
    </section>
  )
}

/** After the finish: the grade with the drawn check, or when it comes; Review when it's open now. */
function Result({
  result,
  state,
  onLeave,
  onReview,
  timeUp,
}: {
  result: CvQuizFinish
  state: AttemptView
  onLeave: () => void
  onReview: (attemptId: number) => void
  timeUp: boolean
}) {
  const { t } = useTranslation()
  const done = result.quiz.attempts.find((a) => a.id === result.attemptId)
  const essay = done?.grade === null
  // Never "your answers were submitted" about some that may not have been.
  const byTime = state.unsent.size > 0 ? t('quiz.timeUp.autoSome') : t('quiz.timeUp.auto')
  const got = done?.grade ?? null
  const grade =
    got !== null
      ? t('quiz.gradeOf', { grade: num(got), max: num(result.quiz.maxGrade ?? 0) })
      : null
  const words = timeUp ? byTime : essay ? t('quiz.result.pending') : t('quiz.result.submitted')
  // The focus comes here, and with it these words. When the student is busy elsewhere in the app, the
  // words alone: the time can run out behind their back.
  const box = useRef<HTMLElement>(null)
  const [said, setSaid] = useState('')
  const all = [words, grade].filter(Boolean).join(' ')
  useEffect(
    () =>
      focusArrival(
        () => box.current,
        () => setSaid(all),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the result comes up
    [],
  )
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label={all}
      className="flex scroll-mt-28 flex-col items-start gap-4 rounded-xl bg-surface-container p-6 outline-none"
    >
      <VisuallyHidden live>{said}</VisuallyHidden>
      <DrawnCheck size={48} />
      {grade ? (
        <>
          <p className="m-0 text-headline-s tabular-nums">{grade}</p>
          {timeUp && <p className="m-0 text-body-m">{byTime}</p>}
        </>
      ) : (
        <p className="m-0 text-body-l">{words}</p>
      )}
      <Unsent state={state} />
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

/** A file on its way, and what waits for it. */
function Uploading({ count, onStop }: { count: number; onStop: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p role="status" className="m-0 text-body-m text-on-surface-variant">
        {t('quiz.uploading', { count: Math.max(1, count) })}
      </p>
      <Button variant="text" size="sm" onClick={onStop}>
        {t('quiz.stopUpload')}
      </Button>
    </div>
  )
}

/** Files that the end came before, though the student then got more time: only they can add them again. */
function Again({ state }: { state: AttemptView }) {
  const { t } = useTranslation()
  if (state.again.size === 0) return null
  return (
    <Banner tone="error" icon="warning" role="alert">
      <span className="flex flex-col gap-1">
        {[...state.again].flatMap(([slot, files]) =>
          files.map((name) => (
            <span key={`${slot} ${name}`} className="[overflow-wrap:anywhere]">
              {t('quiz.files.again', {
                number: state.questions.get(slot)?.number ?? String(slot),
                name,
              })}
            </span>
          )),
        )}
      </span>
    </Banner>
  )
}

/** The answers and files Campus Virtual may not have, in the student's own words, to copy. */
function Unsent({ state }: { state: AttemptView }) {
  const { t } = useTranslation()
  if (state.unsent.size === 0) return null
  const missing = [...state.unsent].map(([slot, { draft, files }]) => {
    const question = state.questions.get(slot)
    const text = draft && (question ? inWords(question, draft) : (draft.text ?? '')).trim()
    return { slot, number: question?.number ?? String(slot), text, files }
  })
  const answers = missing.filter(({ text }) => text !== null)
  return (
    <Banner tone="error" icon="warning" role="alert">
      <span className="flex flex-col gap-2">
        {answers.length > 0 && (
          <span>
            {t('quiz.unsent', {
              count: answers.length,
              numbers: answers.map(({ number }) => number).join(', '),
            })}
          </span>
        )}
        {answers
          .filter(({ text }) => text)
          .map(({ slot, number, text }) => (
            <span key={slot} className="flex flex-col gap-1">
              <span className="text-label-l">{t('quiz.question', { number })}</span>
              <span className="max-h-60 overflow-y-auto text-body-m whitespace-pre-wrap select-text">
                {text}
              </span>
            </span>
          ))}
        {missing.flatMap(({ slot, number, files }) =>
          files.map((name) => (
            <span key={`${slot} ${name}`} className="[overflow-wrap:anywhere]">
              {t('quiz.unsentFile', { number, name })}
            </span>
          )),
        )}
      </span>
    </Banner>
  )
}
