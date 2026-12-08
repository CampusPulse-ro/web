import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { waitingOffline } from '../../api/queryState'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  questionnairePage,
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

type Mode =
  | { kind: 'overview' }
  | { kind: 'answering'; page: CvQuestionnairePage }
  | { kind: 'review'; submissionId: number }

/**
 * A questionnaire in its panel (api #105): the teacher's text, then Answer (or Continue, for a
 * response in progress) when Campus Virtual takes answers, else its own notice (closed, not open
 * yet, answered already) with Open on Campus Virtual; the student's sent answers, each read back.
 * Answering and reading back happen in the same panel. A page CampusPulse can't show is answered
 * on Campus Virtual.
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
  const answering = mode.kind === 'answering'
  useEffect(() => {
    onAnswering(answering)
  }, [answering, onAnswering])

  const open = async () => {
    setOpening(true)
    setFailure(null)
    try {
      setMode({ kind: 'answering', page: await questionnairePage(cmid, 1) })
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
        start={mode.page}
        onLeave={() => {
          setMode({ kind: 'overview' })
          void questionnaire.refetch()
        }}
        onSent={() => {
          setMode({ kind: 'overview' })
          setJustSent(true)
          snack(t('questionnaire.sent'))
        }}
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
      <AnswerCard
        questionnaire={data}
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
  unsupported,
  opening,
  failure,
  onOpen,
}: {
  questionnaire: CvQuestionnaire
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
      : questionnaire.inProgress
        ? t('questionnaire.inProgress')
        : questionnaire.submissions.length > 0
          ? t('questionnaire.again')
          : null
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
      {failure && (
        <Banner tone="error" role="alert">
          {failure}
        </Banner>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {here && (
          <Button icon="edit" loading={opening} onClick={onOpen}>
            {questionnaire.inProgress ? t('questionnaire.continue') : t('questionnaire.answer')}
          </Button>
        )}
        <CvLink href={questionnaire.cvUrl} variant={here ? 'text' : 'tonal'} />
      </div>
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

/** A sent response read back: each question and the answer given, as words. */
function Review({
  cmid,
  submissionId,
  onBack,
}: {
  cmid: number
  submissionId: number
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
  return (
    <div className="flex flex-col gap-4">
      <Button variant="text" icon="arrowBack" className="-ml-3 self-start" onClick={onBack}>
        {t('questionnaire.backToOverview')}
      </Button>
      <h3 ref={top} tabIndex={-1} className="m-0 text-title-m outline-none">
        {data
          ? t('questionnaire.review.title', {
              date: data.submittedAt
                ? format.custom(Date.parse(data.submittedAt), dateTimeOptions)
                : data.submitted,
            })
          : t('questionnaire.yourAnswers')}
      </h3>
      {review.isPending ? (
        <div role="status" aria-label={t('questionnaire.review.loading')}>
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : !data ? (
        <CvNotice
          problem={cvProblemOf(review.error) ?? 'failed'}
          context="activity"
          onRetry={() => void review.refetch()}
          retrying={review.isFetching}
        />
      ) : (
        <dl className="m-0 flex flex-col gap-3">
          {data.questions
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
    case 'essay':
      return answer.value ? [htmlToPlain(answer.value)] : []
    case 'date':
      return answer.value ? [words.date(answer.value)] : []
    case 'number':
    case 'slider':
      return answer.value ? [words.number(answer.value)] : []
    default:
      return answer.value ? [answer.value] : []
  }
}
