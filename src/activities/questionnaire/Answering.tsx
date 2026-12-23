import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { fateOf, sendAndLook } from '../../api/once'
import { useWaitMessage } from '../../auth/codeFlow'
import {
  questionnairePage,
  readQuestionnaire,
  saveQuestionnairePage,
  sentSince,
  submitQuestionnaire,
  type CvQuestionnaire,
  type CvQuestionnaireMove,
  type CvQuestionnairePage,
  type CvQuestionnaireQuestion,
} from '../../api/useCvQuestionnaires'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Modal, ModalActions } from '../../components/Modal'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { CvLink } from '../CvLink'
import { answersOf, draftsOf, isAnswered, type Draft, type Drafts } from './answers'
import { forgetAnswers, keepAnswers, type Kept } from './kept'
import { QuestionnaireQuestion, type Problem } from './Question'

type InputProblem = { kind?: string; questionId?: number | null }
const canAnswer = (questionnaire: CvQuestionnaire | null) => questionnaire?.canAnswer !== false

/**
 * Answering a questionnaire in the app (api #105), a page at a time: the page's questions, then
 * Previous / Next, or Send answers on the last page. Each move saves the page on Campus Virtual
 * (no autosave: writes are counted); what's wrong comes back on its question, Moodle's own refusal
 * as its words, and the answers stay. Sending is irreversible: two steps (L3). From then on the page's
 * answers are kept on the device until it is known that they arrived (`kept.ts`). Leaving a page with
 * changes asks first, unless they are kept.
 */
export function Answering({
  cmid,
  name,
  cvUrl,
  start,
  kept,
  inDoubt,
  onLeave,
  onSent,
  onClosed,
}: {
  cmid: number
  name: string
  cvUrl: string
  start: CvQuestionnairePage
  /** The page's answers from a send that didn't arrive. */
  kept: Kept | null
  /** They may have arrived: Campus Virtual doesn't tell. */
  inDoubt: boolean
  onLeave: () => void
  /** `differs`: the questions for which Campus Virtual shows something else than was sent. */
  onSent: (differs: CvQuestionnaireQuestion[]) => void
  /** It takes no answers any more, and these weren't sent, or it can't be told. */
  onClosed: () => void
}) {
  const { t } = useTranslation()
  const waitMessage = useWaitMessage()
  const [page, setPage] = useState(start)
  const initial = useMemo(() => draftsOf(page.questions), [page])
  const [drafts, setDrafts] = useState<Drafts>(kept?.drafts ?? initial)
  /** The answers on this page are kept: what the student's latest response was before the send. */
  const [held, setHeld] = useState<Pick<Kept, 'before'> | null>(kept)
  const [shownFor, setShownFor] = useState(page)
  const [problems, setProblems] = useState<Record<number, Problem>>({})
  const [failure, setFailure] = useState<string | null>(
    inDoubt ? t('questionnaire.notSent.untold') : null,
  )
  /** Sent without an answer, and Campus Virtual doesn't show whether it is there. */
  const [untold, setUntold] = useState(inDoubt)
  const [busy, setBusy] = useState<CvQuestionnaireMove | 'send' | null>(null)
  const [sending, setSending] = useState<0 | 1 | 2>(0)
  const [leaving, setLeaving] = useState(false)
  const [said, setSaid] = useState('')
  const top = useRef<HTMLHeadingElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const failureBox = useRef<HTMLDivElement>(null)

  // A new page starts from what it holds (React's reset-while-rendering pattern).
  if (shownFor !== page) {
    setShownFor(page)
    setDrafts(initial)
    setProblems({})
    setFailure(null)
  }
  const dirty = JSON.stringify(drafts) !== JSON.stringify(initial)

  // The new page from its top, its heading read out.
  const pageNumber = page.page
  const firstPage = useRef(true)
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false
      return
    }
    top.current?.scrollIntoView({ block: 'start' })
    top.current?.focus({ preventScroll: true })
  }, [pageNumber])

  // A refusal is said above the questions: brought into view (the student is at the buttons).
  useEffect(() => {
    if (!failure) return
    failureBox.current?.scrollIntoView({ block: 'center' })
    failureBox.current?.focus({ preventScroll: true })
  }, [failure])

  const setDraft = (id: number) => (draft: Draft) => {
    setDrafts((current) => ({ ...current, [id]: draft }))
    if (problems[id])
      setProblems((current) => {
        const rest = { ...current }
        delete rest[id]
        return rest
      })
  }

  /** Marks what's wrong, says how many, and takes focus to the first one. */
  const show = (found: Record<number, Problem>) => {
    setProblems(found)
    const ids = Object.keys(found)
    if (ids.length === 0) return
    setSaid('')
    window.requestAnimationFrame(() => {
      setSaid(t('questionnaire.problems', { count: ids.length }))
      const first = root.current?.querySelector<HTMLElement>(`[data-question="${ids[0]}"]`)
      first?.scrollIntoView({ block: 'center' })
      first?.focus({ preventScroll: true })
    })
  }

  /** The same check the API makes first: every required question answered before going on. */
  const missing = () => {
    const found: Record<number, Problem> = {}
    for (const question of page.questions)
      if (question.required && question.id !== null && !isAnswered(question, drafts[question.id]))
        found[question.id] = 'required'
    return found
  }

  const refused = (error: unknown) => {
    const body = (error instanceof ApiError ? error.body : null) as {
      inputProblems?: InputProblem[]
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
    setFailure(
      error instanceof ApiError &&
        error.type === 'campus-virtual-write-refused' &&
        body?.reasons?.length
        ? t('questionnaire.refused', { reason: body.reasons.join(' ') })
        : error instanceof ApiError &&
            (error.type === 'campus-virtual-not-allowed' ||
              error.type === 'campus-virtual-questionnaire-unsupported')
          ? (body?.detail ?? t('questionnaire.notAllowed'))
          : fateOf(error) === 'made'
            ? t('questionnaire.savedNotLoaded')
            : (waitMessage(error) ?? t('questionnaire.saveFailed')),
    )
  }

  const move = async (direction: CvQuestionnaireMove) => {
    setFailure(null)
    if (direction === 'next') {
      const found = missing()
      if (Object.keys(found).length > 0) return show(found)
    }
    setBusy(direction)
    try {
      const next = await saveQuestionnairePage(
        cmid,
        page.page,
        answersOf(page.questions, drafts),
        direction,
      )
      // Campus Virtual has this page's answers now.
      forgetAnswers(cmid)
      setHeld(null)
      setPage(next)
    } catch (error) {
      refused(error)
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
    const answers = answersOf(page.questions, drafts)
    let now: CvQuestionnaire | null = null
    let differs: number[] = []
    try {
      const sent = await sendAndLook(
        `questionnaire:${cmid}`,
        JSON.stringify(answers),
        async () => (now = await readQuestionnaire(cmid)),
        async () => {
          const before = now?.latest ?? null
          keepAnswers(cmid, { name, page, drafts, before })
          setHeld({ before })
          differs = await submitQuestionnaire(cmid, page.page, answers)
        },
        sentSince,
      )
      setSending(0)
      if (sent === 'done') {
        forgetAnswers(cmid)
        return onSent(page.questions.filter(({ id }) => id !== null && differs.includes(id)))
      }
      if ((sent === 'missing' || sent === 'untold') && !canAnswer(now)) return onClosed()
      setUntold(sent === 'untold')
      setFailure(t(`questionnaire.notSent.${sent}`))
    } catch (error) {
      setSending(0)
      // An answer changed meanwhile, and the last page has questions for the student after all.
      if (page.end && error instanceof ApiError && error.type === 'campus-virtual-not-allowed') {
        const now = await questionnairePage(cmid, page.page).catch(() => null)
        if (now && !now.end) {
          setPage(now)
          setShownFor(now)
          setDrafts(draftsOf(now.questions))
          setFailure(t('questionnaire.moreQuestions'))
          return
        }
      }
      refused(error)
    } finally {
      setBusy(null)
    }
  }

  const leave = () => {
    if (dirty && !held) return setLeaving(true)
    // With what was typed since.
    if (held) keepAnswers(cmid, { name, page, drafts, before: held.before })
    onLeave()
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
          onClick={leave}
        >
          {t('questionnaire.backToOverview')}
        </Button>
        <h3 ref={top} tabIndex={-1} className="m-0 text-title-m outline-none">
          {page.end ? t('questionnaire.end.title') : t('questionnaire.page', { page: page.page })}
        </h3>
      </div>
      {page.notice && <Banner tone="info">{page.notice}</Banner>}
      {kept && page === start && !failure && <Banner tone="info">{t('questionnaire.kept')}</Banner>}
      {failure && (
        <div ref={failureBox} tabIndex={-1} className="outline-none">
          <Banner
            tone="error"
            role="alert"
            action={untold ? <CvLink href={cvUrl} variant="tonal" /> : undefined}
          >
            {failure}
          </Banner>
        </div>
      )}
      {/* What the student answered skips the rest: nothing left but to send. */}
      {page.end && <p className="m-0 text-body-l">{t('questionnaire.end.body')}</p>}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {page.questions.map((question, index) => (
          <li key={question.id ?? `label-${index}`}>
            <QuestionnaireQuestion
              question={question}
              draft={question.id === null ? undefined : drafts[question.id]}
              onDraft={question.id === null ? () => undefined : setDraft(question.id)}
              problem={question.id === null ? null : (problems[question.id] ?? null)}
              disabled={busy !== null}
            />
          </li>
        ))}
      </ol>
      {(page.hasNext || page.hasPrevious) && !page.end && (
        <p className="m-0 text-body-s text-on-surface-variant">{t('questionnaire.savedOnMove')}</p>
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
            {t('questionnaire.previous')}
          </Button>
        ) : (
          <span />
        )}
        {page.hasNext ? (
          <Button
            icon="arrowForward"
            loading={busy === 'next'}
            disabled={busy !== null}
            onClick={() => void move('next')}
          >
            {t('questionnaire.next')}
          </Button>
        ) : (
          <Button icon="send" disabled={busy !== null} onClick={askToSend}>
            {t('questionnaire.send')}
          </Button>
        )}
      </div>

      <Modal
        open={sending > 0}
        onClose={() => busy === null && setSending(0)}
        title={
          sending === 1 ? t('questionnaire.sendStep.title') : t('questionnaire.sendStep.finalTitle')
        }
        icon="send"
        variant="dialog"
        busy={busy !== null}
      >
        <p className="m-0 text-body-m text-on-surface-variant">
          {sending === 1 ? t('questionnaire.sendStep.body') : t('questionnaire.sendStep.final')}
        </p>
        {sending === 2 && untold && (
          <p className="m-0 mt-3 text-body-m">{t('questionnaire.sendStep.twice')}</p>
        )}
        <ModalActions>
          {sending === 1 ? (
            <>
              <Button variant="text" data-autofocus onClick={() => setSending(0)}>
                {t('questionnaire.sendStep.back')}
              </Button>
              <Button onClick={() => setSending(2)}>{t('questionnaire.sendStep.continue')}</Button>
            </>
          ) : (
            <>
              <Button
                variant="text"
                data-autofocus
                disabled={busy !== null}
                onClick={() => setSending(1)}
              >
                {t('questionnaire.sendStep.back')}
              </Button>
              <Button icon="send" loading={busy === 'send'} onClick={() => void send()}>
                {t('questionnaire.send')}
              </Button>
            </>
          )}
        </ModalActions>
      </Modal>

      <Modal
        open={leaving}
        onClose={() => setLeaving(false)}
        title={t('questionnaire.leave.title')}
        description={t('questionnaire.leave.body')}
        variant="dialog"
      >
        <ModalActions>
          <Button variant="text" data-autofocus onClick={() => setLeaving(false)}>
            {t('questionnaire.leave.stay')}
          </Button>
          <Button variant="danger" onClick={onLeave}>
            {t('questionnaire.leave.leave')}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  )
}
