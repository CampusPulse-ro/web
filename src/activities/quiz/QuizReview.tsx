import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  useCvQuizReview,
  type CvQuizResponse,
  type CvQuizReviewQuestion,
} from '../../api/useCvQuizzes'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { NothingSaved } from '../../components/LoadStates'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { Skeleton } from '../../components/Skeleton'
import { waitingOffline } from '../../api/queryState'
import { useDateTimeFormat } from '../../i18n/format'
import { FileRow, HtmlContent } from '../assign/Intro'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'
import { STATE_LOOK } from './looks'
import { num, useDuration } from './time'

/**
 * A finished attempt's review (UX spec 06 §6.3), pushed in the quiz panel: when it finished and
 * how long it took, the grade, the question map, then each question read-only as the student
 * answered it, with Moodle's marks, feedback and right answers where the quiz shows them.
 */
export function QuizReview({
  cmid,
  attemptId,
  onBack,
}: {
  cmid: number
  attemptId: number
  onBack: () => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const duration = useDuration()
  const review = useCvQuizReview(cmid, attemptId)
  const data = review.data

  const back = (
    <Button variant="text" icon="arrowBack" className="-ml-3 self-start" onClick={onBack}>
      {t('quiz.review.back')}
    </Button>
  )
  if (waitingOffline(review))
    return (
      <div className="flex flex-col gap-3">
        {back}
        <NothingSaved />
      </div>
    )
  if (review.isPending)
    return (
      <div className="flex flex-col gap-3">
        {back}
        <div role="status" aria-label={t('quiz.review.loading')} className="flex flex-col gap-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-10 w-full rounded-full" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      </div>
    )
  if (!data)
    return (
      <div className="flex flex-col gap-3">
        {back}
        <CvNotice
          problem={cvProblemOf(review.error) ?? 'failed'}
          context="activity"
          onRetry={() => void review.refetch()}
          retrying={review.isFetching}
        />
      </div>
    )

  const started = data.startedAt ? Date.parse(data.startedAt) : null
  const finished = data.finishedAt ? Date.parse(data.finishedAt) : null
  const graded = data.questions.filter((q) => q.type !== 'description')
  return (
    <div className="flex flex-col gap-4">
      {back}
      <SavedDataNotice query={review} />
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-title-l">{t('quiz.review.title', { number: data.number })}</h3>
        {finished && (
          <p className="m-0 text-body-m text-on-surface-variant">
            {started
              ? t('quiz.review.finishedTook', {
                  when: format.custom(finished, dateTimeOptions),
                  took: duration(finished - started),
                })
              : t('quiz.review.finished', { when: format.custom(finished, dateTimeOptions) })}
          </p>
        )}
        {data.grade !== null && data.maxGrade !== null && (
          <p className="m-0 text-title-m tabular-nums">
            {t('quiz.gradeOf', {
              grade: num(data.grade),
              max: num(data.maxGrade),
            })}
          </p>
        )}
      </div>
      {graded.length > 1 && (
        <nav aria-label={t('quiz.map')} className="flex flex-wrap gap-1.5">
          {graded.map((question) => {
            const look = STATE_LOOK[question.state]
            return (
              <a
                key={question.slot}
                href={`#review-${attemptId}-${question.slot}`}
                aria-label={t('quiz.mapItem', {
                  number: question.number,
                  state: t(`quiz.state.${question.state}`),
                })}
                className="cp-state flex h-10 min-w-10 items-center justify-center gap-1 rounded-md bg-surface-container-high px-2 text-label-l text-on-surface tabular-nums no-underline"
              >
                {question.number}
                {look && <Icon name={look.icon} size={16} className={look.tone} />}
              </a>
            )
          })}
        </nav>
      )}
      {data.questions.map((question) => (
        <ReviewQuestion key={question.slot} question={question} attemptId={attemptId} />
      ))}
    </div>
  )
}

function ReviewQuestion({
  question,
  attemptId,
}: {
  question: CvQuizReviewQuestion
  attemptId: number
}) {
  const { t } = useTranslation()
  const look = STATE_LOOK[question.state]
  if (question.type === 'description')
    return <HtmlContent html={question.questionHtml} lines={null} className="text-body-l" />
  return (
    <section
      id={`review-${attemptId}-${question.slot}`}
      aria-labelledby={`review-${attemptId}-${question.slot}-title`}
      className="flex scroll-mt-4 flex-col gap-3 rounded-xl bg-surface-container p-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 id={`review-${attemptId}-${question.slot}-title`} className="m-0 text-title-m">
          {t('quiz.question', { number: question.number })}
        </h4>
        {look && (
          <span className={`flex items-center gap-1 text-label-l ${look.tone}`}>
            <Icon name={look.icon} size={18} />
            {t(`quiz.state.${question.state}`)}
          </span>
        )}
        <span className="flex-1 text-right text-label-l text-on-surface-variant tabular-nums">
          {question.mark !== null
            ? t('quiz.markOf', {
                mark: num(question.mark),
                max: num(question.maxMark),
              })
            : t('quiz.marks', {
                count: question.maxMark,
                value: num(question.maxMark),
              })}
        </span>
      </div>
      <HtmlContent html={question.questionHtml} lines={null} className="text-body-l" />
      <Response response={question.response} />
      {question.files.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {question.files.map((file) => (
            <FileRow key={file.fileId} file={file} />
          ))}
        </ul>
      )}
      {question.feedbackHtml && (
        <div className="flex flex-col gap-1 rounded-lg bg-surface-container-high p-3">
          <HtmlContent html={question.feedbackHtml} lines={null} className="text-body-m" />
        </div>
      )}
      {question.rightAnswerHtml && (
        <HtmlContent html={question.rightAnswerHtml} lines={null} className="text-body-m" />
      )}
    </section>
  )
}

/** The student's response, read-only, as the attempt's control showed it. */
function Response({ response }: { response: CvQuizResponse }) {
  const { t } = useTranslation()
  switch (response.kind) {
    case 'oneChoice':
    case 'severalChoices':
      return (
        <ul className="cp-list m-0 list-none p-0">
          {(response.choices ?? []).map((choice, index) => (
            <li key={index} className="cp-item items-start py-3">
              <Icon
                name={
                  response.kind === 'oneChoice'
                    ? choice.selected
                      ? 'radioButtonChecked'
                      : 'radioButtonUnchecked'
                    : choice.selected
                      ? 'checkBox'
                      : 'checkBoxOutlineBlank'
                }
                className={`mt-0.5 ${choice.selected ? 'text-primary' : 'text-on-surface-variant'}`}
              />
              <span className="cp-item-body gap-1">
                <span className="flex gap-2 text-body-l">
                  {choice.label && <span className="text-on-surface-variant">{choice.label}</span>}
                  {/* Sanitised by the API. */}
                  <span className="cp-html" dangerouslySetInnerHTML={{ __html: choice.html }} />
                </span>
                {choice.selected && (
                  <span className="text-label-m text-on-surface-variant">
                    {t('quiz.review.yourAnswer')}
                  </span>
                )}
              </span>
              {choice.correct !== null && (
                <span
                  className={`flex items-center gap-1 text-label-m ${choice.correct ? 'text-success' : 'text-error'}`}
                >
                  <Icon name={choice.correct ? 'check' : 'close'} size={18} />
                  {choice.correct ? t('quiz.state.correct') : t('quiz.state.incorrect')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )
    case 'text':
      return (
        <p className="m-0 rounded-lg bg-surface-container-high px-3 py-2 text-body-l">
          <span className="text-on-surface-variant">{t('quiz.review.yourAnswerColon')} </span>
          {[response.text, response.unit].filter(Boolean).join(' ') || t('quiz.review.empty')}
        </p>
      )
    case 'essay':
      return response.essayHtml ? (
        <div className="rounded-lg bg-surface-container-high p-3">
          <HtmlContent html={response.essayHtml} lines={null} className="text-body-l" />
        </div>
      ) : (
        <p className="m-0 text-body-m text-on-surface-variant">{t('quiz.review.empty')}</p>
      )
    case 'matching':
      return (
        <ul className="cp-list m-0 list-none p-0">
          {(response.matches ?? []).map((match, index) => (
            <li key={index} className="cp-item flex-wrap py-3">
              <span
                className="cp-html min-w-0 flex-1 text-body-l"
                dangerouslySetInnerHTML={{ __html: match.stemHtml }}
              />
              <span className="text-body-l">{match.chosen ?? t('quiz.review.empty')}</span>
              {match.correct !== null && (
                <Icon
                  name={match.correct ? 'check' : 'close'}
                  size={18}
                  className={match.correct ? 'text-success' : 'text-error'}
                />
              )}
            </li>
          ))}
        </ul>
      )
    case 'ordering':
      return (
        <ol className="m-0 flex flex-col gap-1 pl-6 text-body-l">
          {(response.order ?? []).map((item, index) => (
            // The number stands outside of the text's box.
            <li key={index}>
              <div className="cp-html" dangerouslySetInnerHTML={{ __html: item }} />
            </li>
          ))}
        </ol>
      )
    case 'html':
      return response.html ? <FrozenAnswers html={response.html} /> : null
    default:
      return null
  }
}

/**
 * Gap and cloze questions come back as Moodle draws their review: the answers in disabled form
 * fields, and empty links that open feedback by script. Shown as text instead, so nothing looks
 * editable and nothing is left unnamed for a screen reader.
 */
function FrozenAnswers({ html }: { html: string }) {
  const { t } = useTranslation()
  const blank = t('quiz.review.empty')
  const frozen = useMemo(() => {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
    for (const field of doc.body.querySelectorAll('select, input[type=text]')) {
      const value =
        field.tagName === 'SELECT'
          ? (field.querySelector('option[selected]')?.textContent ?? '')
          : (field.getAttribute('value') ?? '')
      const answer = doc.createElement('span')
      answer.className =
        'inline-block rounded-md bg-surface-container-highest px-2 py-0.5 text-on-surface'
      if (value.trim()) answer.textContent = value.trim()
      else {
        const dash = doc.createElement('span')
        dash.setAttribute('aria-hidden', 'true')
        dash.textContent = '—'
        const name = doc.createElement('span')
        name.className = 'sr-only'
        name.textContent = blank
        answer.append(dash, name)
      }
      field.replaceWith(answer)
    }
    for (const link of doc.body.querySelectorAll('a[href="#"]')) {
      if (!link.textContent?.trim()) link.remove()
    }
    return doc.body.innerHTML
  }, [html, blank])
  return <HtmlContent html={frozen} lines={null} className="text-body-l" />
}
