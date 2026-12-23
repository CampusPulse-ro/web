import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { onlineManager } from '@tanstack/react-query'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { ApiError } from '../../api/client'
import { mayHaveHappened } from '../../api/once'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  answerChoice,
  useCvChoice,
  withdrawChoice,
  type CvChoice,
  type CvChoiceOption,
} from '../../api/useCvForums'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { DrawnCheck } from '../../components/DrawnCheck'
import { Icon } from '../../components/Icon'
import { LinearProgress } from '../../components/LinearProgress'
import { Modal, ModalActions } from '../../components/Modal'
import { radioKeyDown, radioTabIndex } from '../../components/radioKeys'
import { Skeleton } from '../../components/Skeleton'
import { NothingSaved } from '../../components/LoadStates'
import { waitingOffline } from '../../api/queryState'
import { useSnackbar } from '../../components/snackbarContext'
import { useRelativeDue } from '../../i18n/due'
import { useDateTimeFormat } from '../../i18n/format'
import type { DayOfWeek } from '../../timetable/api'
import { useTimetableText } from '../../timetable/hooks'
import { HtmlContent } from '../assign/Intro'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'
import { RemindSwitch } from '../RemindMe'

const DAYS: DayOfWeek[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]
/** A date on that weekday (4 January 2026 was a Sunday), for its name in the UI language. */
const dayDate = (day: DayOfWeek) => `2026-01-${String(4 + DAYS.indexOf(day)).padStart(2, '0')}`

/** Now, every second in the last minute before it opens (else every minute). */
function useClock(opensAt: number | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const left = opensAt === null ? Infinity : opensAt - now
    const step = left > 0 && left < 90_000 ? 1000 : 30_000
    const timer = window.setTimeout(() => setNow(Date.now()), step)
    return () => window.clearTimeout(timer)
  }, [now, opensAt])
  return now
}

/**
 * A choice or a group choice (lab slots) in its panel (`courses-ux/03` §3.11–3.12): before it
 * opens, when (to the second in the last minute) and the options if Campus Virtual shows them;
 * open, live (read again every 10 s): options with their places (a flat bar, "3 left", Full) and
 * the student's classes at the same time; the student's answer as a receipt. Joining or saving
 * asks first, twice when it can't be changed; a place taken meanwhile is said plainly and the list
 * read again.
 */
export function ChoiceView({
  cmid,
  dated,
}: {
  cmid: number
  /** The line under the title says when it closes, or closed. */
  dated: boolean
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const format = useDateTimeFormat()
  const relative = useRelativeDue()
  const text = useTimetableText()
  const choice = useCvChoice(cmid)
  const data = choice.data
  const opensAt = data?.opensAt ? Date.parse(data.opensAt) : null
  const now = useClock(data?.state === 'notOpen' ? opensAt : null)
  /** The options ticked here; null = as Campus Virtual has them. */
  const [picked, setPicked] = useState<number[] | null>(null)
  const [confirm, setConfirm] = useState<'answer' | 'withdraw' | null>(null)
  const [step, setStep] = useState<1 | 2>(1)
  const [busy, setBusy] = useState(false)
  const [lost, setLost] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  // At the opening second, read it again (the options become choosable).
  useEffect(() => {
    if (data?.state !== 'notOpen' || opensAt === null) return
    const wait = opensAt - Date.now()
    if (wait <= 0 || wait > 2_147_000_000) return
    const timer = window.setTimeout(() => void choice.refetch(), wait + 500)
    return () => window.clearTimeout(timer)
  }, [data?.state, opensAt, choice])

  if (waitingOffline(choice)) return <NothingSaved />
  if (choice.isPending)
    return (
      <div role="status" aria-label={t('choice.loading')} className="flex flex-col gap-2">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-14 rounded-md" />
        <Skeleton className="h-14 rounded-md" />
      </div>
    )
  if (!data) {
    const problem = cvProblemOf(choice.error)
    return problem ? (
      <CvNotice
        problem={problem}
        context="activity"
        onRetry={() => void choice.refetch()}
        retrying={choice.isFetching}
      />
    ) : (
      <p className="m-0 text-body-l text-on-surface-variant">{t('activity.notFound')}</p>
    )
  }

  const group = data.kind === 'group'
  const multiple = !group && data.allowMultiple === true
  const final = data.allowUpdate === false
  // Campus Virtual doesn't say, for groups never: the student should know before they join.
  const maybeFinal = data.allowUpdate === null ? ` ${t('choice.maybeFinal')}` : ''
  const chosen = data.options.filter((option) => option.chosen)
  const selection = picked ?? chosen.map((option) => option.id)
  const selected = data.options.filter((option) => selection.includes(option.id))
  const changed =
    selection.length > 0 &&
    (selection.length !== chosen.length || chosen.some((option) => !selection.includes(option.id)))
  const label = (option: CvChoiceOption) => option.text
  // Where Tab enters the options when none is chosen: the first that can be chosen.
  const firstEnabled = data.options.find((o) => data.canAnswer && (!o.full || o.chosen))?.id
  // UPT names lab slots by their time ("Tuesday 16:00-18:00"): the slot line would repeat it.
  const sameTime = (option: CvChoiceOption) =>
    !!option.slot?.startsAt && option.text.includes(option.slot.startsAt.slice(0, 5))

  const toggle = (option: CvChoiceOption) => {
    setLost(null)
    setPicked(
      multiple
        ? selection.includes(option.id)
          ? selection.filter((id) => id !== option.id)
          : [...selection, option.id]
        : [option.id],
    )
  }

  const run = async () => {
    setBusy(true)
    setFailure(null)
    const done = () => {
      if (confirm === 'withdraw') return snack(group ? t('choice.left') : t('choice.removed'))
      snack(
        group ? t('choice.joined', { option: selected.map(label).join(', ') }) : t('choice.saved'),
      )
      setPicked(null)
    }
    try {
      if (confirm === 'answer') await answerChoice(cmid, selection)
      else await withdrawChoice(cmid)
      done()
    } catch (error) {
      // Perhaps only the answer was lost: Campus Virtual says whether it was made.
      if (mayHaveHappened(error)) {
        const now = (await choice.refetch()).data
        const has = now?.options.filter((option) => option.chosen).map((option) => option.id)
        const wanted = confirm === 'withdraw' ? [] : selection
        if (has?.length === wanted.length && has.every((id) => wanted.includes(id))) return done()
      }
      if (error instanceof ApiError && error.type === 'campus-virtual-choice-full') {
        setLost(selected.map(label).join(', '))
        setPicked(null)
        void choice.refetch()
      } else {
        const body = (error instanceof ApiError ? error.body : null) as {
          detail?: string
          reasons?: string[]
          reason?: string | null
        } | null
        if (error instanceof ApiError && error.type === 'campus-virtual-not-allowed')
          void choice.refetch()
        setFailure(
          body?.reasons?.length
            ? body.reasons.join(' ')
            : body?.reason
              ? t(`choice.reason.${body.reason as 'closed'}`)
              : (body?.detail ?? t('choice.failed')),
        )
      }
    } finally {
      setBusy(false)
      setConfirm(null)
      setStep(1)
    }
  }

  // Once saved it can't be changed: a second, plainer question.
  const twoSteps = confirm === 'answer' && final
  return (
    <div className="flex flex-col gap-3">
      {data.introHtml && <HtmlContent html={data.introHtml} lines={4} className="text-body-m" />}
      <Window choice={data} now={now} relative={relative} format={format} dated={dated} />
      {data.state === 'notOpen' && opensAt !== null && opensAt > now && (
        <RemindSwitch
          cmid={cmid}
          kind="signupOpens"
          watched={data.watched}
          onOpen={() => void choice.refetch()}
          className="cp-list"
        />
      )}
      {!onlineManager.isOnline() ? (
        <SavedDataNotice query={choice} />
      ) : choice.isError ? (
        // Not "Live" when the last refresh failed: what's shown is the saved copy (#115).
        <CvNotice
          problem={cvProblemOf(choice.error) ?? 'failed'}
          context="activity"
          savedAt={choice.dataUpdatedAt}
          onRetry={() => void choice.refetch()}
          retrying={choice.isFetching}
        />
      ) : (
        data.state === 'open' && (
          <p className="m-0 flex items-center gap-2 text-label-m text-on-surface-variant">
            <span className="cp-live-dot" aria-hidden="true" />
            {t('choice.live', { time: format.time(choice.dataUpdatedAt) })}
          </p>
        )
      )}
      {final && data.state !== 'closed' && <p className="m-0 text-body-m">{t('choice.once')}</p>}

      {chosen.length > 0 && (
        <div className="flex items-center gap-3 rounded-lg bg-surface-container-high p-3">
          <DrawnCheck size={32} />
          <p className="m-0 flex-1 text-body-l">
            {group
              ? t('choice.youreIn', { option: chosen.map(label).join(', ') })
              : t('choice.yourChoice', { option: chosen.map(label).join(', ') })}
          </p>
          {data.canRemove && (
            <Button variant="text" size="sm" onClick={() => setConfirm('withdraw')}>
              {group ? t('choice.leave') : t('choice.remove')}
            </Button>
          )}
        </div>
      )}

      {lost && (
        <Banner tone="error" role="alert">
          {t('choice.lost', { option: lost })}
        </Banner>
      )}
      {failure && (
        <Banner tone="error" role="alert">
          {t('choice.refused', { message: failure })}
        </Banner>
      )}

      {data.options.length === 0 ? (
        <p className="m-0 text-body-m text-on-surface-variant">
          {data.state === 'notOpen' ? t('choice.optionsLater') : t('choice.noOptions')}
        </p>
      ) : (
        <div
          role={multiple ? 'group' : 'radiogroup'}
          aria-label={data.name}
          className="cp-list"
          onKeyDown={multiple ? undefined : radioKeyDown}
        >
          {data.options.map((option) => {
            const on = selection.includes(option.id)
            const disabled = !data.canAnswer || (option.full && !option.chosen)
            const left =
              option.capacity !== null && option.taken !== null
                ? option.capacity - option.taken
                : null
            return (
              <button
                key={option.id}
                type="button"
                role={multiple ? 'checkbox' : 'radio'}
                aria-checked={on}
                aria-disabled={disabled || undefined}
                tabIndex={
                  multiple
                    ? undefined
                    : radioTabIndex(on, firstEnabled === option.id ? 0 : 1, selection.length > 0)
                }
                onClick={() => !disabled && toggle(option)}
                className={`cp-item cp-state items-start py-3 text-left ${
                  disabled && !option.chosen ? 'cp-item--past text-on-surface-variant' : ''
                }`}
              >
                {data.canAnswer &&
                  (multiple ? (
                    <Icon
                      name={on ? 'checkBox' : 'checkBoxOutlineBlank'}
                      className={`mt-0.5 ${on ? 'text-primary' : 'text-on-surface-variant'}`}
                    />
                  ) : (
                    <span className="cp-radio mt-0.5" aria-hidden="true" />
                  ))}
                <span className="cp-item-body gap-1">
                  <span className="text-body-l">{option.text}</span>
                  {option.slot && !sameTime(option) && (
                    <span className="text-body-m text-on-surface-variant">
                      {[
                        text.weekday(dayDate(option.slot.day)),
                        option.slot.startsAt && option.slot.endsAt
                          ? `${option.slot.startsAt.slice(0, 5)}–${option.slot.endsAt.slice(0, 5)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </span>
                  )}
                  {option.capacity !== null && (
                    <>
                      <LinearProgress
                        value={
                          option.taken !== null ? option.taken / Math.max(1, option.capacity) : null
                        }
                        label={t('choice.places', { name: option.text })}
                      />
                      <span
                        className={`text-body-s tabular-nums ${option.full ? 'text-error' : 'text-on-surface-variant'}`}
                      >
                        {option.full
                          ? t('choice.full', { max: option.capacity })
                          : option.taken !== null && left !== null
                            ? t('choice.taken', { taken: option.taken, max: option.capacity, left })
                            : t('choice.capacity', { max: option.capacity })}
                      </span>
                    </>
                  )}
                  {option.capacity === null && option.taken !== null && (
                    <span className="text-body-s text-on-surface-variant tabular-nums">
                      {t('choice.answers', { count: option.taken })}
                    </span>
                  )}
                  {option.clashes.map((clash) => (
                    <span
                      key={`${clash.subject}-${clash.startsAt}`}
                      className="flex items-center gap-1 text-body-s text-error"
                    >
                      <Icon name="warning" size={14} className="flex-none" />
                      {t('choice.clash', {
                        subject: clash.subject,
                        kind: text.kinds(clash.kinds).toLocaleLowerCase(),
                        time: `${clash.startsAt.slice(0, 5)}–${clash.endsAt.slice(0, 5)}`,
                      })}
                    </span>
                  ))}
                </span>
                {option.chosen && (
                  <span className="cp-item-trail">
                    <Icon name="checkCircle" className="text-primary" />
                    <span className="sr-only">{t('choice.yours')}</span>
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {data.canAnswer && (changed || chosen.length === 0) && (
        <Button
          className="self-end"
          icon={group ? 'howToReg' : 'howToVote'}
          disabled={!changed || busy}
          loading={busy && confirm === 'answer'}
          onClick={() => setConfirm('answer')}
        >
          {group
            ? changed
              ? t(chosen.length ? 'choice.moveTo' : 'choice.join', {
                  option: selected.map(label).join(', '),
                })
              : t('choice.joinNone')
            : chosen.length
              ? t('choice.change')
              : t('choice.save')}
        </Button>
      )}
      {!data.canAnswer && data.reason && data.state !== 'closed' && (
        <p className="m-0 text-body-m text-on-surface-variant">
          {t(`choice.reason.${data.reason}`)}
        </p>
      )}

      <Modal
        open={confirm !== null}
        onClose={() => {
          setConfirm(null)
          setStep(1)
        }}
        busy={busy}
        variant="dialog"
        icon={confirm === 'withdraw' ? 'block' : group ? 'howToReg' : 'howToVote'}
        title={
          step === 2
            ? t('choice.sure')
            : confirm === 'withdraw'
              ? group
                ? t('choice.leaveTitle', { option: chosen.map(label).join(', ') })
                : t('choice.removeTitle')
              : group
                ? t('choice.joinTitle', { option: selected.map(label).join(', ') })
                : t('choice.saveTitle', { option: selected.map(label).join(', ') })
        }
        description={
          step === 2
            ? t('choice.final')
            : confirm === 'withdraw'
              ? group
                ? t('choice.leaveBody')
                : t('choice.withdrawBody')
              : group
                ? `${t('choice.joinBody', { name: data.name })}${maybeFinal}`
                : `${t('choice.answerBody', { name: data.name })}${maybeFinal}`
        }
      >
        <ModalActions>
          <Button
            variant="text"
            data-autofocus
            onClick={() => {
              setConfirm(null)
              setStep(1)
            }}
          >
            {t('choice.cancel')}
          </Button>
          <Button
            variant={confirm === 'withdraw' ? 'danger' : 'filled'}
            loading={busy}
            onClick={() => (twoSteps && step === 1 ? setStep(2) : void run())}
          >
            {twoSteps && step === 1
              ? t('choice.continue')
              : confirm === 'withdraw'
                ? group
                  ? t('choice.leave')
                  : t('choice.remove')
                : group
                  ? t('choice.joinShort')
                  : t('choice.saveShort')}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  )
}

/**
 * Before it opens, when ("Opens Mon 15 Feb, 10:00, in 2 h 14 min", to the second in the last
 * minute); once closed, that. While open, the due line above says when it closes.
 */
function Window({
  choice,
  now,
  relative,
  format,
  dated,
}: {
  choice: CvChoice
  now: number
  relative: (at: number, now: number) => string
  format: ReturnType<typeof useDateTimeFormat>
  dated: boolean
}) {
  const { t } = useTranslation()
  const date = (value: string) => format.custom(Date.parse(value), dateTimeOptions)
  if (choice.state === 'notOpen' && choice.opensAt) {
    const left = Date.parse(choice.opensAt) - now
    return (
      <p className="m-0 text-title-m text-primary tabular-nums">
        {left > 0 && left < 60_000
          ? t('choice.opensInSeconds', {
              date: date(choice.opensAt),
              seconds: Math.ceil(left / 1000),
            })
          : t('choice.opensIn', {
              date: date(choice.opensAt),
              when: relative(Date.parse(choice.opensAt), now),
            })}
      </p>
    )
  }
  if (choice.state === 'closed' && !dated)
    return (
      <p className="m-0 text-title-m text-on-surface-variant">
        {choice.closesAt
          ? t('choice.closedOn', { date: date(choice.closesAt) })
          : t('choice.closed')}
      </p>
    )
  return null
}
