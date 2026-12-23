import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { fateOf, sendOnce } from '../../api/once'
import { useWaitMessage } from '../../auth/codeFlow'
import { waitingOffline } from '../../api/queryState'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  feedbackPage,
  saveFeedbackPage,
  countAnswers,
  submitFeedback,
  useCvFeedback,
  type CvFeedback,
  type CvFeedbackMove,
  type CvFeedbackPage,
} from '../../api/useCvFeedbacks'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { NothingSaved } from '../../components/LoadStates'
import { Modal, ModalActions } from '../../components/Modal'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { Skeleton } from '../../components/Skeleton'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { useDateTimeFormat } from '../../i18n/format'
import { HtmlContent } from '../assign/Intro'
import { CvLink } from '../CvLink'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'
import { answerable, answersOf, draftsOf, isAnswered, type Draft, type Problem } from './answers'
import { FeedbackItemView } from './FeedbackItem'

/**
 * A feedback activity (Moodle's own survey) in its panel (api #107): the intro, Answer or
 * Continue when it takes answers, else why not; whether and when the student submitted (Moodle
 * shows nobody their submitted answers, not even them, and the panel says so). Answering goes a
 * page at a time, saved on Next/Previous; sending is two steps (L3). Moodle submits by itself
 * after the last page with items, so a move past it is refused: the page then offers Submit.
 */
export function FeedbackView({
  cmid,
  onAnswering,
}: {
  cmid: number
  onAnswering: (answering: boolean) => void
}) {
  const { t } = useTranslation()
  const feedback = useCvFeedback(cmid)
  const [page, setPage] = useState<CvFeedbackPage | null>(null)
  const [opening, setOpening] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [thanks, setThanks] = useState<string | null>(null)
  useEffect(() => {
    onAnswering(page !== null)
  }, [page, onAnswering])

  const open = async () => {
    setOpening(true)
    setFailure(null)
    try {
      setPage(await feedbackPage(cmid, 1))
    } catch (error) {
      if (error instanceof ApiError && error.type === 'campus-virtual-feedback-unsupported')
        setUnsupported(true)
      else setFailure(t('feedbackActivity.openFailed'))
    } finally {
      setOpening(false)
    }
  }

  if (waitingOffline(feedback)) return <NothingSaved />
  if (feedback.isPending)
    return (
      <div role="status" aria-label={t('feedbackActivity.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
    )
  const data = feedback.data
  if (!data)
    return (
      <CvNotice
        problem={cvProblemOf(feedback.error) ?? 'failed'}
        context="activity"
        onRetry={() => void feedback.refetch()}
        retrying={feedback.isFetching}
      />
    )

  if (page)
    return (
      <Answering
        cmid={cmid}
        cvUrl={data.cvUrl}
        start={page}
        onLeave={() => {
          setPage(null)
          void feedback.refetch()
        }}
        onSent={(messageHtml) => {
          setPage(null)
          setThanks(messageHtml)
        }}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <SavedDataNotice query={feedback} />
      {thanks !== null && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl bg-success-container p-4 text-on-success-container"
        >
          <p className="m-0 flex items-center gap-2 text-title-m">
            <Icon name="checkCircle" />
            {t('feedbackActivity.sent')}
          </p>
          {thanks.trim() && <HtmlContent html={thanks} className="text-body-m" />}
        </div>
      )}
      {data.introHtml && <HtmlContent html={data.introHtml} />}
      <AnswerCard
        feedback={data}
        unsupported={unsupported}
        opening={opening}
        failure={failure}
        onOpen={() => void open()}
      />
    </div>
  )
}

function AnswerCard({
  feedback,
  unsupported,
  opening,
  failure,
  onOpen,
}: {
  feedback: CvFeedback
  unsupported: boolean
  opening: boolean
  failure: string | null
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const here = feedback.canAnswer && !unsupported
  const lines = [
    feedback.submitted
      ? feedback.submittedAt
        ? t('feedbackActivity.submittedOn', {
            date: format.custom(Date.parse(feedback.submittedAt), dateTimeOptions),
          })
        : t('feedbackActivity.submitted')
      : null,
    feedback.submitted ? t('feedbackActivity.hidden') : null,
    unsupported
      ? t('feedbackActivity.unsupported')
      : !feedback.canAnswer && feedback.reason && feedback.reason !== 'submitted'
        ? t(`feedbackActivity.reason.${feedback.reason}`)
        : null,
    here && feedback.inProgress ? t('feedbackActivity.inProgress') : null,
    here && feedback.submitted && feedback.multipleSubmit ? t('feedbackActivity.again') : null,
    feedback.anonymous ? t('feedbackActivity.anonymous') : null,
  ].filter((line): line is string => !!line)
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
      {lines.map((line) => (
        <p key={line} className="m-0 flex items-start gap-2 text-body-m">
          <Icon name="info" size={18} className="mt-0.5 flex-none text-on-surface-variant" />
          {line}
        </p>
      ))}
      {failure && (
        <Banner tone="error" role="alert">
          {failure}
        </Banner>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {here && (
          <Button icon="edit" loading={opening} onClick={onOpen}>
            {feedback.inProgress ? t('feedbackActivity.continue') : t('feedbackActivity.answer')}
          </Button>
        )}
        <CvLink href={feedback.cvUrl} variant={here ? 'text' : 'tonal'} />
      </div>
    </div>
  )
}

function Answering({
  cmid,
  cvUrl,
  start,
  onLeave,
  onSent,
}: {
  cmid: number
  cvUrl: string
  start: CvFeedbackPage
  onLeave: () => void
  onSent: (messageHtml: string) => void
}) {
  const { t } = useTranslation()
  const waitMessage = useWaitMessage()
  const [page, setPage] = useState(start)
  const initial = useMemo(() => draftsOf(page.items), [page])
  const [drafts, setDrafts] = useState<Record<number, Draft>>(initial)
  const [shownFor, setShownFor] = useState(page)
  const [problems, setProblems] = useState<Record<number, Problem>>({})
  const [failure, setFailure] = useState<string | null>(null)
  /** Sent without an answer, and Campus Virtual doesn't show whether it is there. */
  const [untold, setUntold] = useState(false)
  // Moodle would submit after this page (nothing after it to show): Submit instead of Next.
  const [lastHere, setLastHere] = useState(false)
  const [busy, setBusy] = useState<CvFeedbackMove | 'send' | null>(null)
  const [sending, setSending] = useState<0 | 1 | 2>(0)
  const [leaving, setLeaving] = useState(false)
  const [said, setSaid] = useState('')
  const top = useRef<HTMLHeadingElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const failureBox = useRef<HTMLDivElement>(null)

  if (shownFor !== page) {
    setShownFor(page)
    setDrafts(initial)
    setProblems({})
    setFailure(null)
    setLastHere(false)
  }
  const dirty = JSON.stringify(drafts) !== JSON.stringify(initial)
  const last = !page.hasNext || lastHere

  const pageNumber = page.page
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    top.current?.scrollIntoView({ block: 'start' })
    top.current?.focus({ preventScroll: true })
  }, [pageNumber])
  useEffect(() => {
    if (!failure) return
    failureBox.current?.scrollIntoView({ block: 'center' })
    failureBox.current?.focus({ preventScroll: true })
  }, [failure])

  const show = (found: Record<number, Problem>) => {
    setProblems(found)
    const ids = Object.keys(found)
    if (ids.length === 0) return
    setSaid('')
    window.requestAnimationFrame(() => {
      setSaid(t('feedbackActivity.problems', { count: ids.length }))
      const element = root.current?.querySelector<HTMLElement>(`[data-question="${ids[0]}"]`)
      element?.scrollIntoView({ block: 'center' })
      element?.focus({ preventScroll: true })
    })
  }

  const missing = () => {
    const found: Record<number, Problem> = {}
    for (const item of page.items)
      if (answerable(item) && item.required && !isAnswered(item, drafts[item.id]))
        found[item.id] = 'required'
    return found
  }

  const refused = (error: unknown, direction: CvFeedbackMove | 'send') => {
    const body = (error instanceof ApiError ? error.body : null) as {
      inputProblems?: { kind?: string; questionId?: number | null }[]
      reasons?: string[]
      detail?: string
    } | null
    if (error instanceof ApiError && error.type === 'campus-virtual-invalid-input') {
      const found: Record<number, Problem> = {}
      for (const item of body?.inputProblems ?? [])
        if (item.questionId != null)
          found[item.questionId] =
            item.kind === 'required' ? 'required' : item.kind === 'tooLong' ? 'tooLong' : 'answer'
      if (Object.keys(found).length > 0) return show(found)
    }
    if (
      error instanceof ApiError &&
      error.type === 'campus-virtual-not-allowed' &&
      direction === 'next'
    ) {
      // Nothing after this page: Moodle would submit on moving on (the API refuses that move).
      setLastHere(true)
      return setFailure(t('feedbackActivity.lastHere'))
    }
    setFailure(
      error instanceof ApiError && error.type === 'campus-virtual-write-refused'
        ? t('feedbackActivity.refused')
        : error instanceof ApiError && error.type === 'campus-virtual-not-allowed'
          ? (body?.detail ?? t('feedbackActivity.notAllowed'))
          : fateOf(error) === 'made'
            ? t('questionnaire.savedNotLoaded')
            : (waitMessage(error) ?? t('feedbackActivity.saveFailed')),
    )
  }

  const move = async (direction: CvFeedbackMove) => {
    setFailure(null)
    if (direction === 'next') {
      const found = missing()
      if (Object.keys(found).length > 0) return show(found)
    }
    setBusy(direction)
    try {
      setPage(await saveFeedbackPage(cmid, page.page, answersOf(page.items, drafts), direction))
    } catch (error) {
      refused(error, direction)
    } finally {
      setBusy(null)
    }
  }

  const askToSend = () => {
    setFailure(null)
    const found = missing()
    if (Object.keys(found).length > 0) return show(found)
    setSending(1)
  }

  const send = async () => {
    setBusy('send')
    const answers = answersOf(page.items, drafts)
    let message = ''
    try {
      const sent = await sendOnce(
        `feedback:${cmid}`,
        JSON.stringify(answers),
        () => countAnswers(cmid),
        async () => {
          message = (await submitFeedback(cmid, page.page, answers))?.messageHtml ?? ''
        },
      )
      setSending(0)
      if (sent === 'done') return onSent(message)
      setUntold(sent === 'untold')
      setFailure(t(`questionnaire.notSent.${sent}`))
    } catch (error) {
      setSending(0)
      refused(error, 'send')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div ref={root} className="flex flex-col gap-4">
      <VisuallyHidden live>{said}</VisuallyHidden>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="text"
          icon="arrowBack"
          className="-ml-3"
          disabled={busy !== null}
          onClick={() => (dirty ? setLeaving(true) : onLeave())}
        >
          {t('feedbackActivity.backToOverview')}
        </Button>
        <h3 ref={top} tabIndex={-1} className="m-0 text-title-m outline-none">
          {t('feedbackActivity.page', { page: page.page })}
        </h3>
      </div>
      {failure && (
        <div ref={failureBox} tabIndex={-1} className="outline-none">
          <Banner
            tone={lastHere ? 'info' : 'error'}
            role="alert"
            action={untold ? <CvLink href={cvUrl} variant="tonal" /> : undefined}
          >
            {failure}
          </Banner>
        </div>
      )}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {page.items.map((item) => (
          <li key={item.id}>
            <FeedbackItemView
              item={item}
              draft={drafts[item.id]}
              onDraft={(draft) => {
                setDrafts((current) => ({ ...current, [item.id]: draft }))
                if (problems[item.id])
                  setProblems((current) => {
                    const rest = { ...current }
                    delete rest[item.id]
                    return rest
                  })
              }}
              problem={problems[item.id] ?? null}
              disabled={busy !== null}
            />
          </li>
        ))}
      </ol>
      {(page.hasNext || page.hasPrevious) && (
        <p className="m-0 text-body-s text-on-surface-variant">
          {t('feedbackActivity.savedOnMove')}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {page.hasPrevious ? (
          <Button
            variant="tonal"
            icon="arrowBack"
            loading={busy === 'previous'}
            disabled={busy !== null}
            onClick={() => void move('previous')}
          >
            {t('feedbackActivity.previous')}
          </Button>
        ) : (
          <span />
        )}
        {last ? (
          <Button icon="send" disabled={busy !== null} onClick={askToSend}>
            {t('feedbackActivity.submit')}
          </Button>
        ) : (
          <Button
            icon="arrowForward"
            loading={busy === 'next'}
            disabled={busy !== null}
            onClick={() => void move('next')}
          >
            {t('feedbackActivity.next')}
          </Button>
        )}
      </div>

      <Modal
        open={sending > 0}
        onClose={() => busy === null && setSending(0)}
        title={
          sending === 1
            ? t('feedbackActivity.sendStep.title')
            : t('feedbackActivity.sendStep.finalTitle')
        }
        icon="send"
        variant="dialog"
        busy={busy !== null}
      >
        <p className="m-0 text-body-m text-on-surface-variant">
          {sending === 1
            ? t('feedbackActivity.sendStep.body')
            : t('feedbackActivity.sendStep.final')}
        </p>
        {sending === 2 && untold && (
          <p className="m-0 mt-3 text-body-m">{t('questionnaire.sendStep.twice')}</p>
        )}
        <ModalActions>
          {sending === 1 ? (
            <>
              <Button variant="text" data-autofocus onClick={() => setSending(0)}>
                {t('feedbackActivity.sendStep.back')}
              </Button>
              <Button onClick={() => setSending(2)}>
                {t('feedbackActivity.sendStep.continue')}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="text"
                data-autofocus
                disabled={busy !== null}
                onClick={() => setSending(1)}
              >
                {t('feedbackActivity.sendStep.back')}
              </Button>
              <Button icon="send" loading={busy === 'send'} onClick={() => void send()}>
                {t('feedbackActivity.submit')}
              </Button>
            </>
          )}
        </ModalActions>
      </Modal>

      <Modal
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('feedbackActivity.leave.title')}
        description={t('feedbackActivity.leave.body')}
        variant="dialog"
      >
        <ModalActions>
          <Button variant="text" data-autofocus onClick={() => setLeaving(false)}>
            {t('feedbackActivity.leave.stay')}
          </Button>
          <Button variant="danger" onClick={onLeave}>
            {t('feedbackActivity.leave.leave')}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  )
}
