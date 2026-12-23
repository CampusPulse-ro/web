import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { components } from '../../api/schema'
import { useCvAssignment, type CvFileRef } from '../../api/useCampusVirtualActivities'
import { useGradeFormat } from '../../courses/format'
import { Icon } from '../../components/Icon'
import { useBytes } from '../../i18n/bytes'
import { useDateTimeFormat } from '../../i18n/format'
import type { PanelInfo } from '../info'
import { FILE_ICON, kindOfFile } from './files'
import { FileRow, HtmlContent } from './Intro'

type CvInfo = Extract<PanelInfo, { kind: 'cv' }>
type Feedback = components['schemas']['CampusVirtualAssignmentFeedback']
type Grading = components['schemas']['CampusVirtualGrading']
type SubmittedFile = components['schemas']['CampusVirtualSubmittedFile']

/**
 * The teacher's grade and feedback (#141, spec 05 §5.9), first in a graded assignment's panel:
 * the grade, when it was given, the comments, the student's work with the teacher's notes drawn
 * on it (Moodle's annotated PDF) and the feedback files, each opening in the file viewer. Without
 * feedback to show, only where the grade is (`gradeState`, #110 on the API): being marked, or graded
 * and not released yet (a marking workflow, or a grade the teacher hid); nothing when not graded. A
 * reopened assignment's grade is its previous attempt's, and says so.
 */
export function GradeCard({ info }: { info: CvInfo }) {
  const { t } = useTranslation()
  const { detail } = useCvAssignment(info.course?.id ?? null, info.cmid)
  const titleId = useId()
  const feedback = detail?.feedback ?? null
  const updated = useGradeUpdated(info.cmid, feedback)
  if (!detail) return null
  if (!feedback) {
    // An older saved copy has no `gradeState`: as not graded.
    const state = detail.gradeState
    if (detail.assignment.grading === 'none' || (state !== 'notReleased' && state !== 'inMarking'))
      return null
    return (
      <section
        aria-labelledby={titleId}
        className="flex items-start gap-3 rounded-xl bg-surface-container p-4"
      >
        <Icon
          name={state === 'inMarking' ? 'rateReview' : 'hourglassTop'}
          className="flex-none text-on-surface-variant"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={titleId} className="m-0 text-title-m">
            {t('assign.feedback.title')}
          </h3>
          <p className="m-0 text-body-m text-on-surface-variant">
            {state === 'inMarking'
              ? t('assign.feedback.inMarking')
              : t('assign.feedback.notReleased')}
          </p>
        </div>
      </section>
    )
  }
  const previous = detail.submission.status === 'reopened'
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl bg-surface-container p-4"
    >
      <FeedbackBody
        feedback={feedback}
        grading={detail.assignment.grading}
        handedIn={detail.submission.files}
        titleId={titleId}
        title={
          previous
            ? t('assign.feedback.previousTitle')
            : detail.assignment.grading === 'none'
              ? t('assign.feedback.feedbackTitle')
              : t('assign.feedback.title')
        }
        updated={updated}
      />
    </section>
  )
}

/**
 * A reopened assignment's earlier attempts, newest first, under the submission: what was handed
 * in each time and the feedback it got.
 */
export function PreviousAttempts({ info }: { info: CvInfo }) {
  const { t } = useTranslation()
  const day = useShortDate()
  const { detail } = useCvAssignment(info.course?.id ?? null, info.cmid)
  const titleId = useId()
  const attempts = detail?.previousAttempts ?? []
  if (!detail || attempts.length === 0) return null
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h3 id={titleId} className="m-0 text-title-m">
        {t('assign.feedback.earlier')}
      </h3>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {attempts.map((attempt) => {
          const headingId = `${titleId}-${attempt.number}`
          return (
            <li key={attempt.number}>
              <article
                aria-labelledby={headingId}
                className="flex flex-col gap-3 rounded-xl border border-outline-variant p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h4 id={headingId} className="m-0 text-title-s">
                    {t('assign.feedback.attempt', { number: attempt.number + 1 })}
                  </h4>
                  {attempt.modifiedAt && (
                    <span className="text-label-l text-on-surface-variant">
                      {t('assign.feedback.handedIn', { date: day(attempt.modifiedAt) })}
                    </span>
                  )}
                </div>
                <HandedIn files={attempt.files} text={attempt.text} />
                {attempt.feedback && (
                  <div className="flex flex-col gap-3 border-t border-outline-variant pt-3">
                    <FeedbackBody
                      feedback={attempt.feedback}
                      grading={detail.assignment.grading}
                      handedIn={attempt.files}
                      title={t('assign.feedback.title')}
                      level={5}
                    />
                  </div>
                )}
              </article>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** A grade and its feedback: the heading row, the grade, the comments, the files. */
function FeedbackBody({
  feedback,
  grading,
  handedIn,
  title,
  titleId,
  updated = false,
  level = 3,
}: {
  feedback: Feedback
  grading: Grading
  /** What was handed in: names the annotated PDF after it. */
  handedIn: SubmittedFile[]
  title: string
  titleId?: string
  updated?: boolean
  level?: 3 | 5
}) {
  const { t } = useTranslation()
  const day = useShortDate()
  const grades = useGradeFormat()
  const Heading = level === 3 ? 'h3' : 'h5'
  // The gradebook's value, as the Grades view shows it: points in the app's own numbers, a scale's
  // item or a letter in Moodle's words (`text`). Without it, the grade as the assignment words it.
  const value = feedback.gradeValue
  const shown =
    value && (value.text || (grading === 'points' && value.grade != null))
      ? grades.grade(value)
      : null
  const grade = grading === 'none' ? null : (shown ?? feedback.grade)
  // Named after what was handed in, so the student knows it's their own work, marked up.
  const base = baseOf(handedIn)
  const annotated = feedback.annotatedPdf
    ? {
        ...feedback.annotatedPdf,
        name: base
          ? t('assign.feedback.annotated', { name: base })
          : t('assign.feedback.annotatedWork'),
      }
    : null
  const files = [...(annotated ? [annotated] : []), ...feedback.files]

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Heading id={titleId} className={`m-0 ${level === 3 ? 'text-title-m' : 'text-title-s'}`}>
          {title}
        </Heading>
        {feedback.gradedAt && (
          <span className="text-label-l text-on-surface-variant">
            {t('assign.feedback.graded', { date: day(feedback.gradedAt) })}
          </span>
        )}
      </div>
      {grade && (
        <p className="m-0 flex flex-wrap items-center gap-3">
          <span className={`tabular-nums ${level === 3 ? 'text-display-s' : 'text-headline-s'}`}>
            {grade}
          </span>
          {updated && (
            <span className="cp-chip cp-chip--small bg-tertiary-container text-on-tertiary-container">
              {t('assign.feedback.updated')}
            </span>
          )}
        </p>
      )}
      {feedback.commentsHtml && <HtmlContent html={feedback.commentsHtml} />}
      {files.length > 0 && (
        <ul
          className="m-0 flex list-none flex-col gap-1 p-0"
          aria-label={t('assign.feedback.files')}
        >
          {files.map((file) => (
            <FileRow key={file.fileId} file={file} />
          ))}
        </ul>
      )}
      {feedback.other.map((part) => (
        <div key={part.type} className="flex flex-col gap-2">
          <p className="m-0 text-title-s">{part.name}</p>
          {part.html && <HtmlContent html={part.html} className="text-body-m" />}
          {part.files.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={part.name}>
              {part.files.map((file) => (
                <FileRow key={file.fileId} file={file} />
              ))}
            </ul>
          )}
        </div>
      ))}
    </>
  )
}

/** Files that were handed in, each opening in the viewer (one without an id only listed). */
export function HandedInFiles({ files, label }: { files: SubmittedFile[]; label: string }) {
  const bytes = useBytes()
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={label}>
      {files.map((file) =>
        file.fileId ? (
          <FileRow key={file.fileId} file={asFileRef(file, file.fileId)} />
        ) : (
          <li
            key={file.name}
            className="flex items-center gap-3 rounded-md bg-surface-container-high px-3 py-2.5"
          >
            <Icon
              name={FILE_ICON[kindOfFile(file.name)]}
              size={20}
              className="text-on-surface-variant"
            />
            <span className="min-w-0 flex-1 truncate text-body-m">{file.name}</span>
            <span className="text-body-s text-on-surface-variant tabular-nums">
              {bytes(file.bytes)}
            </span>
          </li>
        ),
      )}
    </ul>
  )
}

/** What an earlier attempt handed in: its files (they open when Campus Virtual lets us read them)
 * and its online text. */
function HandedIn({ files, text }: { files: SubmittedFile[]; text: string }) {
  const { t } = useTranslation()
  if (files.length === 0 && !text)
    return <p className="m-0 text-body-m text-on-surface-variant">{t('assign.status.nothing')}</p>
  return (
    <div className="flex flex-col gap-2">
      {files.length > 0 && (
        <HandedInFiles files={files} label={t('assign.feedback.handedInFiles')} />
      )}
      {text && (
        // Plain text: code in it isn't HTML.
        <p
          tabIndex={0}
          role="group"
          aria-label={t('assign.textLabel')}
          className="m-0 max-h-60 overflow-y-auto rounded-md bg-surface-container-high p-3 text-body-m break-words whitespace-pre-wrap"
        >
          {text}
        </p>
      )}
    </div>
  )
}

const asFileRef = (file: SubmittedFile, fileId: string): CvFileRef => ({
  fileId,
  name: file.name,
  mimeType: file.mimeType,
  size: file.bytes,
  modifiedAt: null,
})

/** What the annotated PDF is named after: the one file handed in (without its extension), else
 * null ("Your work"). */
function baseOf(files: SubmittedFile[]): string | null {
  return files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : null
}

/** "9 Dec" (spec 05 §5.9), with the year when it isn't this one. */
function useShortDate() {
  const format = useDateTimeFormat()
  return (value: string) => {
    const at = Date.parse(value)
    const thisYear = new Date(at).getFullYear() === new Date().getFullYear()
    return format.custom(at, {
      day: 'numeric',
      month: 'short',
      ...(thisYear ? {} : { year: 'numeric' }),
    })
  }
}

const seenKey = 'campuspulse.seenGrades'

/**
 * Whether the grade changed since the student last saw it (spec 05 §5.9: "Updated"), remembered
 * on this device by assignment; the first sight of a grade isn't an update.
 */
function useGradeUpdated(cmid: number, feedback: Feedback | null): boolean {
  const now = feedback ? `${feedback.grade ?? ''}|${feedback.gradedAt ?? ''}` : null
  const [before] = useState(() => readSeen()[cmid] ?? null)
  useEffect(() => {
    if (now === null) return
    const seen = readSeen()
    if (seen[cmid] === now) return
    seen[cmid] = now
    try {
      localStorage.setItem(seenKey, JSON.stringify(seen))
    } catch {
      // Storage blocked: no "Updated", which is only less.
    }
  }, [cmid, now])
  return now !== null && before !== null && before !== now
}

function readSeen(): Record<number, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(seenKey) ?? '{}')
    return typeof value === 'object' && value !== null ? (value as Record<number, string>) : {}
  } catch {
    return {}
  }
}
