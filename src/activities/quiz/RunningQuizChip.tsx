import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useWorkspace } from '../../workspace/context'
import { cmRef } from '../refs'
import { clearRunningQuiz, countdown, requestResume, useRunningQuiz } from './running'
import { clock } from './time'

/** How long "time's up" stays before the way back goes. */
const TIME_UP_SHOWN_MS = 120_000
/** The height of the bar at the foot of a phone's screen, which ends above it. */
export const QUIZ_BAR = 48

/**
 * The way back to a quiz attempt running in the app (Sebastian's decision for secure-window
 * quizzes, which every UPT quiz is): while the student is elsewhere in the app (another course, a
 * file, Messages), the attempt keeps running on Campus Virtual, and this says so, with the time
 * left, from anywhere. A tap opens the quiz and continues the attempt.
 * `rail`: in the rail, on wider screens. `chip`: over a phone's page, above the navigation bar, at the
 * left (a page's main button sits at the right). `bar`: at the foot of a phone's screen (an opened
 * activity or conversation), in room of its own, because a screen can have a field there.
 */
export function RunningQuizChip({
  as,
  bottom = 0,
}: {
  as: 'rail' | 'chip' | 'bar'
  /** The bar's distance from the window's foot: the on-screen keyboard's height. */
  bottom?: number
}) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const running = useRunningQuiz()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running?.endsAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [running?.endsAt])
  // Time's up: said for two minutes (Campus Virtual hands it in, or gives the grace period the quiz
  // allows; the quiz shows which), then the way back goes.
  const over = running?.endsAt != null && now > running.endsAt + TIME_UP_SHOWN_MS
  useEffect(() => {
    if (over && running) clearRunningQuiz(running.cmid)
  }, [over, running])
  if (!running || over) return null
  const left = countdown(running.endsAt !== null ? running.endsAt - now : null, running.timed)
  const timeUp = left === 0
  const open = () => {
    requestResume(running.cmid)
    ws.open(cmRef(running.cmid))
  }
  const label = timeUp
    ? t('quiz.running.labelTimeUp', { name: running.name })
    : left !== null
      ? t('quiz.running.labelLeft', { name: running.name, time: clock(left) })
      : t('quiz.running.label', { name: running.name })
  if (as === 'rail')
    return (
      <button type="button" className="cp-nav-item" aria-label={label} onClick={open}>
        <span className="cp-nav-ind relative text-live">
          <Icon name="quiz" />
          <span aria-hidden="true" className="cp-live-dot absolute top-0.5 right-3" />
        </span>
        <span className="cp-nav-label text-label-m text-live tabular-nums">
          {timeUp
            ? t('quiz.running.timeUpShort')
            : left !== null
              ? clock(left)
              : t('quiz.running.short')}
        </span>
      </button>
    )
  return (
    <button
      type="button"
      aria-label={label}
      onClick={open}
      className={`cp-state fixed flex items-center gap-2 bg-surface-container-highest px-4 text-label-l text-live ${
        as === 'bar'
          ? 'inset-x-0 justify-center'
          : 'bottom-24 left-4 z-40 rounded-full py-2.5 shadow-elevation-2'
      }`}
      style={as === 'bar' ? { bottom, height: QUIZ_BAR } : undefined}
    >
      <span aria-hidden="true" className="cp-live-dot" />
      <Icon name="quiz" size={20} />
      <span aria-hidden="true" className="tabular-nums">
        {timeUp
          ? t('quiz.running.chipTimeUp')
          : left !== null
            ? t('quiz.running.chipLeft', { time: clock(left) })
            : t('quiz.running.chip')}
      </span>
    </button>
  )
}
