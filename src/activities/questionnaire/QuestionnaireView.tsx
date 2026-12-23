import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { waitingOffline } from '../../api/queryState'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  questionnairePage,
  sentSince,
  useCvQuestionnaire,
  useCvQuestionnaireReview,
  type CvQuestionnaire,
  type CvQuestionnairePage,
  type CvQuestionnaireQuestion,
} from '../../api/useCvQuestionnaires'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { NothingSaved } from '../../components/LoadStates'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { Skeleton } from '../../components/Skeleton'
import { useSnackbar } from '../../components/snackbarContext'
import { useDateTimeFormat } from '../../i18n/format'
import { HtmlContent } from '../assign/Intro'
import { CvLink } from '../CvLink'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'
import { htmlToPlain } from '../quiz/answers'
import { Answering } from './Answering'
import { forgetAnswers, keptAnswers, type Kept } from './kept'

type Mode =
  | { kind: 'overview' }
  | { kind: 'answering'; page: CvQuestionnairePage; kept: Kept | null }
  | { kind: 'review'; submissionId: number }
  /** What the student had answered when it closed: from Campus Virtual, and the page kept here. */
  | { kind: 'unsent'; submissionId: number | null }

/**
 * A questionnaire in its panel (api #105): the teacher's text, then Answer (or Continue, for a
 * response in progress) when Campus Virtual takes answers, else its own notice (closed, not open
 * yet, answered already) with Open on Campus Virtual; the student's sent answers, each read back.
 * Answering and reading back happen in the same panel. A page CampusPulse can't show is answered
 * on Campus Virtual. It says "sent" only for what Campus Virtual is known to have (api #201): answers
 * whose send didn't arrive are offered again, or shown once it's too late.
 */
export function QuestionnaireView({
  cmid,
  onAnswering,
}: {
  cmid: number
  /** While the questionnaire is being answered (its page takes the whole width). */
  onAnswering: (answering: boolean) => void
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const questionnaire = useCvQuestionnaire(cmid)
  const [mode, setMode] = useState<Mode>({ kind: 'overview' })
  const [opening, setOpening] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  /** Back from sending: focus goes to the list the answers are now in. */
  const [justSent, setJustSent] = useState(false)
  /** Back because it closed: focus goes to what that means for the answers. */
  const [justClosed, setJustClosed] = useState(false)
  /** The questions for which Campus Virtual shows something else than was just sent. */
  const [differs, setDiffers] = useState<CvQuestionnaireQuestion[]>([])
  const [kept, setKept] = useState(() => keptAnswers(cmid))
  const answering = mode.kind === 'answering'
  useEffect(() => {
    onAnswering(answering)
  }, [answering, onAnswering])

  // A send that got no answer has arrived after all: nothing is left to keep.
  const arrived =
    kept !== null && !!questionnaire.data && sentSince({ latest: kept.before }, questionnaire.data)
  useEffect(() => {
    if (arrived) forgetAnswers(cmid)
  }, [arrived, cmid])
  const unsent = arrived ? null : kept

  const toOverview = () => {
    setMode({ kind: 'overview' })
    setKept(keptAnswers(cmid))
  }

  const open = async () => {
    setOpening(true)
    setFailure(null)
    setDiffers([])
    try {
      const page = await questionnairePage(cmid, unsent?.page.page ?? 1)
      setMode({ kind: 'answering', page, kept: unsent })
    } catch (error) {
      if (error instanceof ApiError && error.type === 'campus-virtual-questionnaire-unsupported')
        setUnsupported(true)
      else if (error instanceof ApiError && error.type === 'campus-virtual-not-allowed') {
        void questionnaire.refetch()
        setFailure(t('questionnaire.notAllowed'))
      } else setFailure(t('questionnaire.openFailed'))
    } finally {
      setOpening(false)
    }
  }

  if (waitingOffline(questionnaire)) return <NothingSaved />
  if (questionnaire.isPending)
    return (
      <div role="status" aria-label={t('questionnaire.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-28 rounded-xl" />
      </div>
    )
  const data = questionnaire.data
  if (!data)
    return (
      <CvNotice
        problem={cvProblemOf(questionnaire.error) ?? 'failed'}
        context="activity"
        onRetry={() => void questionnaire.refetch()}
        retrying={questionnaire.isFetching}
      />
    )

  if (mode.kind === 'answering')
    return (
      <Answering
        cmid={cmid}
        name={data.name}
        cvUrl={data.cvUrl}
        start={mode.page}
        kept={mode.kept}
        inDoubt={mode.kept !== null && data.latest?.status === 'unknown'}
        onLeave={() => {
          toOverview()
          void questionnaire.refetch()
        }}
        onSent={(differs) => {
          toOverview()
          setDiffers(differs)
          setJustSent(differs.length === 0)
          if (differs.length === 0) snack(t('questionnaire.sent'))
        }}
        onClosed={() => {
          toOverview()
          setJustClosed(true)
        }}
      />
    )
  if (mode.kind === 'unsent')
    return (
      <Review
        cmid={cmid}
        submissionId={mode.submissionId}
        unsent
        kept={unsent}
        onBack={toOverview}
      />
    )
  if (mode.kind === 'review')
    return (
      <Review
        cmid={cmid}
        submissionId={mode.submissionId}
        onBack={() => setMode({ kind: 'overview' })}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <SavedDataNotice query={questionnaire} />
      {data.introHtml && <HtmlContent html={data.introHtml} />}
      {differs.length > 0 && <Differs questions={differs} cvUrl={data.cvUrl} />}
      <AnswerCard
        questionnaire={data}
        kept={unsent}
        focusOutcome={justClosed}
        onUnsent={() => {
          setJustClosed(false)
          setMode({
            kind: 'unsent',
            submissionId: data.latest?.status === 'sent' ? null : (data.latest?.id ?? null),
          })
        }}
        unsupported={unsupported}
        opening={opening}
        failure={failure}
        onOpen={() => void open()}
      />
      <Sent
        questionnaire={data}
        focus={justSent}
        onReview={(id) => {
          setJustSent(false)
          setMode({ kind: 'review', submissionId: id })
        }}
      />
    </div>
  )
}

/** Answer / Continue here, or why not (Moodle's notice), or "answer it on Campus Virtual". */
function AnswerCard({
  questionnaire,
  kept,
  focusOutcome,
  onUnsent,
  unsupported,
  opening,
  failure,
  onOpen,
}: {
  questionnaire: CvQuestionnaire
  kept: Kept | null
  focusOutcome: boolean
  /** Shows what was answered and not sent. */
  onUnsent: () => void
  unsupported: boolean
  opening: boolean
  failure: string | null
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const here = questionnaire.canAnswer && !unsupported
  const line = unsupported
    ? t('questionnaire.unsupported')
    : !questionnaire.canAnswer
      ? (questionnaire.notice ?? t('questionnaire.closed'))
      : kept && questionnaire.latest?.status !== 'unknown'
        ? t('questionnaire.keptHere')
        : questionnaire.inProgress
          ? t('questionnaire.inProgress')
          : questionnaire.submissions.length > 0
            ? t('questionnaire.again')
            : null
  const { latest, canAnswer } = questionnaire
  const doubtful = latest?.status === 'unknown'
  // It closed first, or Campus Virtual doesn't say. Plain information: it also comes for one that was
  // sent on Campus Virtual itself.
  const outcome = doubtful
    ? t('questionnaire.untoldLatest')
    : !canAnswer && (kept || latest?.status === 'begun')
      ? t('questionnaire.closedUnsent')
      : null
  const outcomeLine = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (focusOutcome) outcomeLine.current?.focus()
  }, [focusOutcome])
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
      {line && (
        <p className="m-0 flex items-start gap-2 text-body-m">
          <Icon
            name={here ? 'info' : 'lock'}
            size={18}
            className="mt-0.5 flex-none text-on-surface-variant"
          />
          {line}
        </p>
      )}
      {outcome && (
        <p
          ref={outcomeLine}
          tabIndex={-1}
          className="m-0 flex items-start gap-2 text-body-m outline-none"
        >
          <Icon name="info" size={18} className="mt-0.5 flex-none text-on-surface-variant" />
          {outcome}
        </p>
      )}
      {failure && (
        <Banner tone="error" role="alert">
          {failure}
        </Banner>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {here && (
          <Button icon="edit" loading={opening} onClick={onOpen}>
            {questionnaire.inProgress || kept
              ? t('questionnaire.continue')
              : t('questionnaire.answer')}
          </Button>
        )}
        {!canAnswer && outcome && (kept || latest?.id != null) && (
          <Button variant="tonal" icon="rateReview" onClick={onUnsent}>
            {t('questionnaire.seeUnsent')}
          </Button>
        )}
        <CvLink href={questionnaire.cvUrl} variant={here ? 'text' : 'tonal'} />
      </div>
    </div>
  )
}

/** Sent, but Campus Virtual shows other answers: which ones, by number, or by their text. */
function Differs({ questions, cvUrl }: { questions: CvQuestionnaireQuestion[]; cvUrl: string }) {
  const { t, i18n } = useTranslation()
  const list = new Intl.ListFormat(i18n.resolvedLanguage === 'ro' ? 'ro' : 'en-GB')
  const numbers = questions.flatMap(({ number }) => number ?? [])
  const short = (html: string) => {
    const text = htmlToPlain(html).replace(/\s+/g, ' ')
    return text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text
  }
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <Banner
        tone="info"
        icon="warning"
        role="alert"
        action={<CvLink href={cvUrl} variant="tonal" />}
      >
        {numbers.length === questions.length
          ? t('questionnaire.differs.numbered', {
              count: numbers.length,
              numbers: list.format(numbers),
            })
          : t('questionnaire.differs.named', {
              questions: list.format(
                questions.map(({ html }) =>
                  t('questionnaire.differs.quoted', { text: short(html) }),
                ),
              ),
            })}
      </Banner>
    </div>
  )
}

/** The answers the student sent, each opening its read-back. */
function Sent({
  questionnaire,
  focus,
  onReview,
}: {
  questionnaire: CvQuestionnaire
  focus: boolean
  onReview: (submissionId: number) => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focus) heading.current?.focus()
  }, [focus])
  if (questionnaire.submissions.length === 0) return null
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h3 ref={heading} id={titleId} tabIndex={-1} className="m-0 text-title-m outline-none">
        {t('questionnaire.yourAnswers')}
      </h3>
      <ul className="cp-list">
        {questionnaire.submissions.map((submission) => (
          <li key={submission.id}>
            <button
              type="button"
              className="cp-item cp-state w-full text-left"
              onClick={() => onReview(submission.id)}
            >
              <span className="cp-item-lead">
                <Icon name="checkCircle" className="text-success" />
              </span>
              <span className="cp-item-body">
                <span className="text-body-l">
                  {t('questionnaire.sentOn', {
                    date: submission.submittedAt
                      ? format.custom(Date.parse(submission.submittedAt), dateTimeOptions)
                      : submission.submitted,
                  })}
                </span>
              </span>
              <Icon name="chevronRight" size={20} className="text-on-surface-variant" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A response read back: each question and the answer given, as words. One that wasn't sent (`unsent`)
 * has the answers of its last page only here (`kept`). */
function Review({
  cmid,
  submissionId,
  unsent = false,
  kept = null,
  onBack,
}: {
  cmid: number
  submissionId: number | null
  unsent?: boolean
  kept?: Kept | null
  onBack: () => void
}) {
  const { t, i18n } = useTranslation()
  const format = useDateTimeFormat()
  const review = useCvQuestionnaireReview(cmid, submissionId)
  const numberFormat = (value: number) =>
    new Intl.NumberFormat(i18n.resolvedLanguage === 'ro' ? 'ro-RO' : 'en-GB', {
      maximumFractionDigits: 6,
    }).format(value)
  const words: Words = {
    date: (value) =>
      Number.isNaN(Date.parse(value))
        ? value
        : format.custom(Date.parse(`${value}T12:00:00`), {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }),
    number: (value) => {
      const number = Number(value.replace(',', '.'))
      return Number.isFinite(number) ? numberFormat(number) : value
    },
  }
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    top.current?.focus({ preventScroll: true })
  }, [])
  const data = review.data
  const questions = withKept(data?.questions ?? [], kept)
  return (
    <div className="flex flex-col gap-4">
      <Button variant="text" icon="arrowBack" className="-ml-3 self-start" onClick={onBack}>
        {t('questionnaire.backToOverview')}
      </Button>
      <h3 ref={top} tabIndex={-1} className="m-0 text-title-m outline-none">
        {unsent
          ? t('questionnaire.review.unsent')
          : data
            ? t('questionnaire.review.title', {
                date: data.submittedAt
                  ? format.custom(Date.parse(data.submittedAt), dateTimeOptions)
                  : data.submitted,
              })
            : t('questionnaire.yourAnswers')}
      </h3>
      {review.isLoading ? (
        <div role="status" aria-label={t('questionnaire.review.loading')}>
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : questions.length === 0 ? (
        <CvNotice
          problem={cvProblemOf(review.error) ?? 'failed'}
          context="activity"
          onRetry={() => void review.refetch()}
          retrying={review.isFetching}
        />
      ) : (
        <dl className="m-0 flex flex-col gap-3">
          {questions
            .filter((question) => question.kind !== 'label')
            .map((question, index) => (
              <div
                key={question.id ?? index}
                className="flex flex-col gap-1 rounded-xl bg-surface-container p-4"
              >
                <dt className="flex gap-2 text-body-m text-on-surface-variant">
                  {question.number && (
                    <span className="tabular-nums">
                      {t('questionnaire.number', { number: question.number })}
                    </span>
                  )}
                  {htmlToPlain(question.html)}
                </dt>
                {answerLines(question, words).length > 0 ? (
                  answerLines(question, words).map((line) => (
                    <dd key={line} className="m-0 text-body-l whitespace-pre-line">
                      {line}
                    </dd>
                  ))
                ) : (
                  <dd className="m-0 text-body-l text-on-surface-variant">
                    {t('questionnaire.review.none')}
                  </dd>
                )}
              </div>
            ))}
        </dl>
      )}
    </div>
  )
}

/** The questions with the answers kept here in place of Campus Virtual's: it took those out to send
 * them. What it doesn't list at all comes after. */
function withKept(questions: CvQuestionnaireQuestion[], kept: Kept | null) {
  if (!kept) return questions
  const { drafts, page } = kept
  const answered = new Map(
    page.questions.flatMap((question) => {
      const { id } = question
      if (id === null) return []
      const { value = null, values = null, rows = null, other = null } = drafts[id] ?? {}
      const answer = drafts[id] ? { questionId: id, value, values, rows, other } : null
      return [[id, { ...question, answer }] as const]
    }),
  )
  const known = new Set(questions.map(({ id }) => id))
  return [
    ...questions.map((question) => answered.get(question.id ?? -1) ?? question),
    ...[...answered.values()].filter(({ id }) => !known.has(id)),
  ]
}

interface Words {
  date: (value: string) => string
  number: (value: string) => string
}

/** An answer as words: the options chosen (and an "other"'s text), each row's column, the value
 * (a date and a number as the app's language writes them). */
function answerLines(question: CvQuestionnaireQuestion, words: Words): string[] {
  const answer = question.answer
  if (!answer) return []
  const option = (value: string) => {
    const found = question.options.find((item) => item.value === value)
    const text = found ? htmlToPlain(found.html) : value
    return found?.other && answer.other ? `${text} ${answer.other}` : text
  }
  switch (question.kind) {
    case 'yesNo':
    case 'oneChoice':
    case 'dropdown':
      return answer.value ? [option(answer.value)] : []
    case 'severalChoices':
      return (answer.values ?? []).map(option)
    case 'rate':
      return question.rows
        .filter((row) => answer.rows?.[row.id] !== undefined)
        .map((row) => {
          const value = answer.rows?.[row.id] ?? ''
          const column = question.columns.find((item) => item.value === value)
          const name =
            htmlToPlain(row.html) || [row.leftLabel, row.rightLabel].filter(Boolean).join(' – ')
          return `${name}: ${column?.label ?? value}`
        })
    case 'date':
      return answer.value ? [words.date(answer.value)] : []
    case 'number':
    case 'slider':
      return answer.value ? [words.number(answer.value)] : []
    default:
      return answer.value ? [answer.value] : []
  }
}
