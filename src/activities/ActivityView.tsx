import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { Skeleton } from '../components/Skeleton'
import { NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { useRelativeDue } from '../i18n/due'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import { AssignmentDates } from './AssignmentDates'
import { GradeCard, PreviousAttempts } from './assign/Feedback'
import { Intro } from './assign/Intro'
import { QuestionnaireView } from './questionnaire/QuestionnaireView'
import { AttendanceView } from './attendance/AttendanceView'
import { DatabaseView } from './database/DatabaseView'
import { FeedbackView } from './feedback/FeedbackView'
import { SubmissionCard } from './assign/SubmissionCard'
import { SubmissionComments } from './assign/Comments'
import { CourseAvatar } from './CourseAvatar'
import { shortCodeOf, useCourseLooks } from './courseLook'
import { CvLink } from './CvLink'
import { CvNotice } from './CvNotice'
import { dateTimeOptions } from './dates'
import { rememberActivity } from './hints'
import { usePanelInfo, type PanelInfo } from './info'
import { useCvAssignment } from '../api/useCampusVirtualActivities'
import { eventWordOf, KIND_ICON, materialKinds, type EventWord } from './kinds'
import { MaterialView } from './MaterialView'
import { ChoiceView } from './choice/ChoiceView'
import { ForumView } from './forum/ForumView'
import { NewsView } from './forum/NewsView'
import { DiscussionView } from './forum/DiscussionView'
import { ConversationView } from '../messages/ConversationView'
import { NotificationsView } from '../notifications/NotificationsView'
import { FileViewer, UnnamedFile } from '../files/FileViewer'
import { GradesView } from '../courses/Grades'
import { OwnDeadlineView } from './OwnDeadlineView'
import type { PanelRef } from './refs'
import { WhenRow } from './WhenRow'
import { QuizView } from './quiz/QuizView'

/**
 * Where the view is shown (`courses-ux-spec` decision 2, "one view, three frames"): a workspace
 * panel (its header already names it), Deadlines' detail pane, or a pushed screen on the phone
 * (both show the heading here).
 */
export type Frame = 'panel' | 'pane' | 'screen'

/**
 * What an activity or deadline is, when it's due and where it stands: the same component in every
 * frame. Campus Virtual assignments show their submission; other activities say what CampusPulse
 * can show and open on Campus Virtual; the student's own deadlines can be ticked off and edited.
 * At 720 px and wider (a wide pane or panel) the dates move to a column on the right.
 */
export function ActivityView({
  panelRef,
  frame,
  titleId,
  onGone,
}: {
  panelRef: PanelRef
  frame: Frame
  /** The heading's id in the pane and screen frames (focused when the screen opens). */
  titleId?: string
  /** Its thing was deleted here (an own deadline): the frame closes. */
  onGone?: () => void
}) {
  const { t } = useTranslation()
  const { info, pending, problem, missing, query } = usePanelInfo(panelRef)
  // A quiz attempt on screen takes the view's whole width (no When beside it).
  const [attempting, setAttempting] = useState(false)
  // Kept for this tab, so the view stays when the activity leaves the timeline (handed in). Only
  // the timeline's own entries (an activity opened from a course page has none).
  const shownDeadline =
    info?.kind === 'cv' && !info.gone && info.deadline.id > 0 ? info.deadline : null
  useEffect(() => {
    if (shownDeadline) rememberActivity(shownDeadline)
  }, [shownDeadline])

  if (info?.kind === 'file')
    return info.file ? (
      <FileViewer info={info.file} heading={frame !== 'panel'} titleId={titleId} />
    ) : (
      <UnnamedFile fileId={info.fileId} heading={frame !== 'panel'} titleId={titleId} />
    )

  if (info?.kind === 'grades')
    return (
      <div className="flex flex-col gap-4">
        {frame !== 'panel' && <GradesHeading info={info} titleId={titleId} />}
        <GradesView courseId={info.courseId} />
      </div>
    )

  if (info?.kind === 'conv' || info?.kind === 'dm')
    return (
      <ConversationView
        conversationId={info.kind === 'conv' ? info.id : undefined}
        userId={info.kind === 'dm' ? info.userId : undefined}
        frame={frame}
        titleId={titleId}
        onGone={onGone}
      />
    )

  if (info?.kind === 'notifications')
    return (
      <div className="flex flex-col gap-4">
        {frame !== 'panel' && (
          <h2
            id={titleId}
            tabIndex={titleId ? -1 : undefined}
            className="m-0 text-headline-s outline-none"
          >
            {info.title}
          </h2>
        )}
        <NotificationsView />
      </div>
    )

  if (info?.kind === 'discussion')
    return (
      <DiscussionView
        id={info.id}
        courseId={info.courseId}
        titleId={frame !== 'panel' ? titleId : undefined}
      />
    )

  if (info?.kind === 'news')
    return (
      <div className="flex flex-col gap-4">
        {frame !== 'panel' && (
          <h2
            id={titleId}
            tabIndex={titleId ? -1 : undefined}
            className="m-0 text-headline-s outline-none"
          >
            {info.title}
          </h2>
        )}
        {problem ? (
          <CvNotice problem={problem} context="activity" />
        ) : (
          <NewsView courseId={info.courseId} />
        )}
      </div>
    )

  if (pending && waitingOffline(query)) return <NothingSaved />
  if (pending)
    return (
      <div role="status" aria-label={t('activity.loading')} className="flex flex-col gap-3 py-2">
        {frame !== 'panel' && <Skeleton className="h-13 w-52 rounded-full" />}
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-3 h-40 rounded-xl" />
      </div>
    )

  if (!info) {
    if (problem)
      return (
        <CvNotice
          problem={problem}
          context="activity"
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      )
    return (
      <p className="m-0 py-2 text-body-l text-on-surface-variant">
        {missing ? t('activity.missing') : t('activity.notFound')}
      </p>
    )
  }

  if (info.kind === 'own')
    return (
      <OwnDeadlineView
        deadline={info.deadline}
        frame={frame}
        titleId={titleId}
        onDeleted={onGone}
      />
    )

  const material = materialKinds.has(info.activity)
  return (
    <div className="flex flex-col gap-4">
      {frame !== 'panel' && <ActivityHeading info={info} titleId={titleId} />}
      {/* Linking or connecting is the panel's to say; how fresh the data is, each view says for
          its own (one line, not two that disagree: #115). */}
      {(problem === 'notLinked' || problem === 'notConnected' || problem === 'reconnect') && (
        <CvNotice problem={problem} context="activity" />
      )}
      {info.gone && !material && (
        <p className="m-0 flex items-start gap-2 text-body-m text-on-surface-variant">
          <Icon name="info" size={18} className="mt-0.5" />
          {t('activity.leftTimeline')}
        </p>
      )}
      <div className="@container">
        <div
          className={`grid gap-6 ${
            info.dated && !attempting
              ? '@min-[720px]:grid-cols-[minmax(0,1fr)_280px] @min-[720px]:gap-10'
              : ''
          }`}
        >
          <div className="flex min-w-0 flex-col gap-4">
            {frame === 'panel' && info.dated && <DueLine info={info} />}
            {info.activity === 'assign' ? (
              <>
                {/* Graded: the grade and the teacher's feedback first (spec 05 §5.9). */}
                <GradeCard info={info} />
                <Intro cmid={info.cmid} />
                <SubmissionCard info={info} frame={frame} />
                <PreviousAttempts info={info} />
                <SubmissionComments
                  courseId={info.course?.id ?? null}
                  cmid={info.cmid}
                  course={info.course ? shortCodeOf(info.course) : info.title}
                />
              </>
            ) : info.activity === 'forum' ? (
              <ForumView cmid={info.cmid} courseId={info.course?.id ?? null} />
            ) : info.activity === 'choice' || info.activity === 'choicegroup' ? (
              <ChoiceView cmid={info.cmid} />
            ) : info.activity === 'quiz' ? (
              <QuizView cmid={info.cmid} frame={frame} onAttempting={setAttempting} />
            ) : info.activity === 'questionnaire' ? (
              <QuestionnaireView cmid={info.cmid} onAnswering={setAttempting} />
            ) : info.activity === 'attendance' ? (
              <AttendanceView cmid={info.cmid} />
            ) : info.activity === 'feedback' ? (
              <FeedbackView cmid={info.cmid} onAnswering={setAttempting} />
            ) : info.activity === 'data' ? (
              <DatabaseView cmid={info.cmid} />
            ) : material ? (
              <MaterialView info={info} />
            ) : (
              <CvOnlyCard info={info} />
            )}
          </div>
          {info.dated && !attempting && <WhenList info={info} />}
        </div>
      </div>
    </div>
  )
}

/** The view's own heading in the pane and screen frames: course, kind, name, when it's due. */
export function ActivityHeading({
  info,
  titleId,
}: {
  info: Extract<PanelInfo, { kind: 'cv' }>
  titleId?: string
}) {
  const { t } = useTranslation()
  const looks = useCourseLooks()
  return (
    <div className="flex flex-col gap-1">
      <div className="mb-2 flex items-center gap-3">
        <CourseAvatar look={looks(info.course)} size={52} />
        <div className="min-w-0">
          <p className="m-0 truncate text-body-m text-on-surface-variant">
            {info.course?.fullName ?? t('activity.noCourse')}
          </p>
          <p className="m-0 flex items-center gap-1 text-label-m text-on-surface-variant">
            <Icon name={KIND_ICON[info.activity]} size={14} />
            {t(`activity.kind.${info.activity}`)}
          </p>
        </div>
      </div>
      <h2
        id={titleId}
        tabIndex={titleId ? -1 : undefined}
        className="m-0 text-headline-s outline-none"
      >
        {info.title}
      </h2>
      {info.dated && <DueLine info={info} />}
    </div>
  )
}

/** The grades view's own heading in the pane and screen frames: the course and "Grades". */
function GradesHeading({
  info,
  titleId,
}: {
  info: Extract<PanelInfo, { kind: 'grades' }>
  titleId?: string
}) {
  const { t } = useTranslation()
  const looks = useCourseLooks()
  return (
    <div className="flex items-center gap-3">
      <CourseAvatar look={looks(info.course)} size={52} />
      <div className="min-w-0">
        <p className="m-0 truncate text-body-m text-on-surface-variant">
          {info.course?.fullName ?? t('activity.noCourse')}
        </p>
        <h2
          id={titleId}
          tabIndex={titleId ? -1 : undefined}
          className="m-0 text-headline-s outline-none"
        >
          {t('grades.title')}
        </h2>
      </div>
    </div>
  )
}

/**
 * "Due in 7 days" in primary; once passed, the date it was due in error. An assignment with an
 * extension counts to the extension (the original due date stays in the When list).
 */
export function DueLine({ info }: { info: Extract<PanelInfo, { kind: 'cv' }> }) {
  const { t } = useTranslation()
  const now = useMinute()
  const relative = useRelativeDue()
  const format = useDateTimeFormat()
  const { detail } = useCvAssignment(info.course?.id ?? null, info.cmid, info.activity === 'assign')
  const timeline = Date.parse(info.deadline.dueAt)
  const extension = detail?.submission.extensionDueAt
    ? Date.parse(detail.submission.extensionDueAt)
    : null
  const extended = extension !== null && extension > timeline
  const dueAt = extended ? extension : timeline
  const word = eventWordOf(info.deadline.eventType)
  const past = dueAt < now
  return (
    <p className={`m-0 text-title-m tabular-nums ${past ? 'text-error' : 'text-primary'}`}>
      {extended
        ? past
          ? t('activity.extendedPast', { date: format.custom(dueAt, dateTimeOptions) })
          : t('activity.extendedFuture', { when: relative(dueAt, now) })
        : past
          ? t(`activity.past.${word}`, { date: format.custom(dueAt, dateTimeOptions) })
          : t(`activity.future.${word}`, { when: relative(dueAt, now) })}
    </p>
  )
}

/** D's "When" list: the dates that matter and what each means. */
function WhenList({ info }: { info: Extract<PanelInfo, { kind: 'cv' }> }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const word: EventWord = eventWordOf(info.deadline.eventType)
  const dueAt = Date.parse(info.deadline.dueAt)
  return (
    <section aria-labelledby={`when-${info.cmid}`} className="flex min-w-0 flex-col">
      <h3 id={`when-${info.cmid}`} className="cp-section-title mt-0">
        {t('activity.when')}
      </h3>
      <ul className="cp-list">
        <WhenRow
          icon="schedule"
          date={format.custom(dueAt, dateTimeOptions)}
          meaning={t(`activity.event.${word}`)}
        />
        {info.activity === 'assign' && <AssignmentDates info={info} />}
      </ul>
      {/* Other kinds have it in their card. */}
      {info.cvUrl && info.activity === 'assign' && (
        <CvLink href={info.cvUrl} className="mt-3 -ml-3 self-start" />
      )}
    </section>
  )
}

/**
 * For every activity CampusPulse can't show yet (`courses-ux/03` §3.11, "Opens on Campus
 * Virtual"): what it is, one plain reason, and the way to it. Left-aligned like the rest.
 */
function CvOnlyCard({ info }: { info: Extract<PanelInfo, { kind: 'cv' }> }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
      <p className="m-0 text-title-m">{t(`activity.kind.${info.activity}`)}</p>
      <p className="m-0 text-body-m text-on-surface-variant">
        {info.activity === 'other' ? t('cvOnly.reasonOther') : t('cvOnly.reason')}
      </p>
      {info.cvUrl && <CvLink href={info.cvUrl} variant="tonal" className="self-start" />}
    </div>
  )
}
