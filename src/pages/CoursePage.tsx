import { m } from 'motion/react'
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom'
import { useCourseLooks } from '../activities/courseLook'
import { CvNotice } from '../activities/CvNotice'
import { cvProblemOf } from '../api/useCampusVirtualActivities'
import {
  cvContentsKey,
  cvCourseListKey,
  noAccessOf,
  recordCourseVisit,
  useCvContents,
  useCvCourse,
  useCvCourseList,
  useCvGrades,
  useCvKeptCourse,
  useSetSectionParts,
  type CvContents,
  type CvCourseCode,
  type CvGrades,
  type CvItem,
} from '../api/useCvCourses'
import { queryClient } from '../api/queryClient'
import { api } from '../api/client'
import { useAuth } from '../auth'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { rememberLeaving } from '../components/origin'
import { RemoveCourseDialog, SaveCourseDialog, SaveProgress } from '../files/CourseFiles'
import { removeCourseFiles, useDeviceFiles } from '../files/device'
import type { FileInfo } from '../files/meta'
import { startSaving } from '../files/saveJobs'
import { useBytes } from '../i18n/bytes'
import { EmptyState } from '../components/EmptyState'
import { NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { IconButton } from '../components/IconButton'
import { MenuButton, type MenuEntry } from '../components/Menu'
import { Modal, ModalActions } from '../components/Modal'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Segmented } from '../components/Segmented'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { TopAppBar } from '../components/TopAppBar'
import { CourseAvatar } from '../activities/CourseAvatar'
import { useWindowClass } from '../design/media'
import { fade } from '../design/motion'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import { useCourseClasses } from '../courses/classes'
import { Contents, type ContentsFocus } from '../courses/Contents'
import { leavesOf } from '../courses/model'
import { useCourseDue, type CvDue } from '../courses/due'
import { useCourseMeta } from '../courses/format'
import { GradeList, GradesCard } from '../courses/Grades'
import { StaffCard, StaffChips } from '../courses/Staff'
import { AnnouncementsRow } from '../courses/Announcements'
import { SignupsCard } from '../courses/Signups'
import { NextClasses, UpNext } from '../courses/UpNext'
import { usePageArea } from '../workspace/context'

/** Visits waiting to be sent after a course page closed, by course. */
const leaving = new Map<number, number>()

/** Page-area widths (`courses-ux/02` §2.1): two columns from here, the phone layout below 720. */
const TWO_COLUMNS = 1100
const ONE_COLUMN = 720
/** From here the bar has room for "Open on Campus Virtual" beside the course's name; else it is in ⋮. */
const LINK_IN_BAR = 760

/**
 * A course's page (`courses-ux/02`): its header (name, code in words, staff with their timetable
 * roles), Up next, its sections arranged by part, by week or as on Campus Virtual, and its grades.
 * Everything opens in place (activities in panels). The visit is recorded when the student
 * leaves, so what's new stays marked while they look. A course Campus Virtual no longer gives
 * shows what CampusPulse kept, read-only.
 */
export function CoursePage() {
  const params = useParams()
  const courseId = Number(params.courseId)
  if (!Number.isInteger(courseId) || courseId <= 0) return <NotACourse />
  return <CourseScreen key={courseId} courseId={courseId} />
}

function NotACourse() {
  const { t } = useTranslation()
  return (
    <div className="p-8">
      <EmptyState icon="menuBook" title={t('course.notFound')} />
    </div>
  )
}

function CourseScreen({ courseId }: { courseId: number }) {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const page = usePageArea()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const list = useCvCourseList(linked)
  const detail = useCvCourse(courseId, linked)
  const contents = useCvContents(courseId, linked)
  const grades = useCvGrades(courseId, linked)
  const noAccess = noAccessOf(detail.error) ?? noAccessOf(contents.error)
  const kept = useCvKeptCourse(courseId, noAccess?.historyAvailable === true)
  const problem = linked
    ? noAccess
      ? null
      : cvProblemOf(contents.error ?? detail.error)
    : 'notLinked'
  const usable = linked && problem !== 'notConnected'
  const history = noAccess !== null

  // The same object while `at` and `section` stay (a panel opening rewrites the address's `open`):
  // the course's contents don't render again for it (#199).
  const search = new URLSearchParams(location.search)
  const atParam = search.get('at')
  const sectionParam = search.get('section')
  const focus = useMemo<ContentsFocus | null>(() => {
    const at = Number(atParam)
    return Number.isInteger(at) && at > 0
      ? { cmid: at }
      : sectionParam
        ? { section: sectionParam }
        : null
  }, [atParam, sectionParam])

  // It grew out of its card, and Back runs it into it again (`PageFlight`). A layout cleanup: the
  // page is still there then.
  useLayoutEffect(() => () => rememberLeaving(`course:${courseId}`), [courseId])

  // The visit counts when the student leaves (new items stay marked while they look), or hides
  // the tab. Sent a moment after leaving, so a remount (React's development double-mount) isn't
  // a visit.
  const seen = usable && !history && contents.isSuccess
  useEffect(() => {
    if (!seen) return
    window.clearTimeout(leaving.get(courseId))
    const onHide = () => {
      if (document.visibilityState === 'hidden')
        void recordCourseVisit(courseId).catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      leaving.set(
        courseId,
        window.setTimeout(() => {
          leaving.delete(courseId)
          void recordCourseVisit(courseId)
            .then(() => {
              void queryClient.invalidateQueries({ queryKey: cvCourseListKey })
              void queryClient.invalidateQueries({ queryKey: cvContentsKey(courseId) })
            })
            .catch(() => undefined)
        }, 50),
      )
    }
  }, [seen, courseId])

  // The header comes from the list (it flew in from a card) until the course's own arrives.
  const summary = list.data?.groups.flatMap((group) => group.courses).find((c) => c.id === courseId)
  const keptCourse = kept.data?.course
  const head = usable ? (detail.data ?? summary ?? keptCourse ?? null) : null
  const shownContents: CvContents | undefined = history
    ? (kept.data?.contents ?? undefined)
    : contents.data
  const shownGrades: CvGrades | undefined = history ? (kept.data?.grades ?? undefined) : grades.data

  const back = () => {
    if (window.history.state?.idx > 0) navigate(-1)
    else navigate('/courses')
  }

  const courseFiles = useMemo(() => filesOf(contents.data, courseId), [contents.data, courseId])
  const twoColumns = !compact && page.width >= TWO_COLUMNS
  const phoneLike = compact || page.width < ONE_COLUMN

  return (
    <div className={compact ? '' : 'mx-auto w-full max-w-295 px-6'}>
      <title>{t('pageTitle', { page: head?.fullName ?? t('nav.courses') })}</title>
      <Header
        courseId={courseId}
        head={head}
        compact={compact}
        linkInBar={!compact && page.width >= LINK_IN_BAR}
        onBack={back}
        history={history}
        retagged={shownContents ? allRetags(shownContents) : false}
        cvUrl={detail.data?.cvUrl ?? summary?.cvUrl ?? null}
        files={history ? [] : courseFiles}
      />
      <div className={`flex flex-col gap-4 px-4 ${compact ? 'pb-10' : 'px-2 pb-10'}`}>
        {detail.data && !history && <StaffChips course={detail.data} />}
        <SaveProgress courseId={courseId} />
        {problem && (
          <CvNotice
            problem={problem}
            context="course"
            savedAt={contents.data ? contents.dataUpdatedAt : null}
            onRetry={() => {
              void contents.refetch()
              void detail.refetch()
            }}
            retrying={contents.isFetching}
          />
        )}
        {!problem && !history && contents.data && <SavedDataNotice query={contents} />}
        {history && (
          <HistoryBanner
            kept={kept.data?.course.keptAt ?? null}
            pending={kept.isPending}
            available={noAccess?.historyAvailable ?? false}
          />
        )}
        {!history && summary && <NotStarted startDate={summary.startDate} code={summary.code} />}

        {!usable ? null : history && !noAccess?.historyAvailable ? null : !shownContents ? (
          // What's on its way, if anything: the kept copy in history mode, else the contents. A
          // problem has its notice above; offline with nothing saved says so (#115).
          (history ? waitingOffline(kept) : waitingOffline(contents)) ? (
            <NothingSaved />
          ) : (
              history
                ? kept.isPending && kept.fetchStatus !== 'idle'
                : contents.isPending && !problem
            ) ? (
            <BodySkeleton label={t('course.loading')} />
          ) : null
        ) : (
          <Body
            courseId={courseId}
            code={head?.code.code ?? null}
            contents={shownContents}
            grades={shownGrades}
            history={history}
            twoColumns={twoColumns}
            phoneLike={phoneLike}
            compact={compact}
            focus={focus}
            detail={detail.data ?? null}
            lastVisitAt={summary?.lastVisitAt ?? null}
          />
        )}
      </div>
    </div>
  )
}

/** Every file of a course's resources and folders, once each. */
function filesOf(contents: CvContents | undefined, courseId: number): FileInfo[] {
  if (!contents) return []
  const seen = new Map<string, FileInfo>()
  for (const section of contents.sections)
    for (const item of leavesOf(section.items))
      if (item.modName === 'resource' || item.modName === 'folder')
        for (const file of item.files)
          seen.set(file.fileId, { ...file, courseId, cmid: item.cmid, cvUrl: item.cvUrl })
  return [...seen.values()]
}

/** Whether the student has re-tagged any section here (the menu then offers Reset grouping). */
function allRetags(contents: CvContents): boolean {
  return contents.sections.some(
    (section) =>
      section.retagged || section.items.some((item) => item.subsection?.retagged === true),
  )
}

function Header({
  courseId,
  head,
  compact,
  linkInBar,
  onBack,
  history,
  retagged,
  cvUrl,
  files,
}: {
  courseId: number
  head: { id: number; fullName: string; shortName: string; code: CvCourseCode } | null
  compact: boolean
  linkInBar: boolean
  onBack: () => void
  history: boolean
  retagged: boolean
  cvUrl: string | null
  /** The course's files (resources and folders), for saving them all. */
  files: FileInfo[]
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const meta = useCourseMeta()
  const looks = useCourseLooks()
  const navigate = useNavigate()
  const reset = useSetSectionParts(courseId)
  const [forgetting, setForgetting] = useState(false)
  const [savingAll, setSavingAll] = useState(false)
  const [removingAll, setRemovingAll] = useState(false)
  const device = useDeviceFiles()
  const saved = Object.values(device).filter((entry) => entry.saved && entry.courseId === courseId)
  const savedSize = saved.reduce((sum, entry) => sum + entry.size, 0)
  const bytes = useBytes()
  const look = head ? looks(head) : null
  const metaLine = head ? meta(head.code, head.shortName) : undefined

  const entries: MenuEntry[] = [
    ...(!linkInBar && cvUrl && !history
      ? [
          {
            label: t('course.openOnCv'),
            icon: 'openInNew' as const,
            onSelect: () => window.open(cvUrl, '_blank', 'noopener,noreferrer'),
          },
        ]
      : []),
    {
      label: t('panel.copyLink'),
      icon: 'link',
      onSelect: () => {
        void navigator.clipboard
          ?.writeText(`${window.location.origin}/courses/${courseId}`)
          .then(() => snack(t('panel.linkCopied')))
          .catch(() => snack(t('panel.linkNotCopied')))
      },
    },
    ...(retagged && !history
      ? [
          {
            label: t('course.resetGrouping'),
            icon: 'restartAlt' as const,
            onSelect: () =>
              reset.mutate('reset', {
                onSuccess: () => snack(t('course.groupingReset')),
                onError: () => snack(t('course.section.retagFailed')),
              }),
          },
        ]
      : []),
    ...(files.length > 0
      ? [
          {
            label: t('course.files.save'),
            icon: 'cloudDownload' as const,
            onSelect: () => setSavingAll(true),
          },
        ]
      : []),
    ...(saved.length > 0
      ? [
          {
            label: t('course.files.remove', { size: bytes(savedSize) }),
            icon: 'delete' as const,
            onSelect: () => setRemovingAll(true),
          },
        ]
      : []),
    ...(history
      ? [
          {
            label: t('course.history.forget'),
            icon: 'delete' as const,
            onSelect: () => setForgetting(true),
          },
        ]
      : []),
  ]

  return (
    <>
      <TopAppBar
        large={compact}
        title={
          compact ? (
            (head?.fullName ?? t('course.title'))
          ) : (
            <span className="flex items-center gap-3">
              {look && <CourseAvatar look={look} size={40} past={history} />}
              {/* "Course" until it's known (loading, no access): never an empty heading. */}
              <span data-page-title="" className="truncate">
                {head?.fullName ?? t('course.title')}
              </span>
            </span>
          )
        }
        smallTitle={head?.fullName ?? t('course.title')}
        subtitle={metaLine}
        leading={<IconButton icon="arrowBack" label={t('course.back')} onClick={onBack} />}
        actions={
          <>
            {linkInBar && cvUrl && !history && (
              <Button
                variant="text"
                icon="openInNew"
                onClick={() => window.open(cvUrl, '_blank', 'noopener,noreferrer')}
              >
                {t('course.openOnCv')}
              </Button>
            )}
            <MenuButton label={t('course.more')} entries={entries} />
          </>
        }
      />
      <SaveCourseDialog
        open={savingAll}
        count={files.length}
        size={files.reduce((sum, file) => sum + (file.size ?? 0), 0)}
        onClose={() => setSavingAll(false)}
        onSave={() => {
          setSavingAll(false)
          startSaving(courseId, files)
        }}
      />
      <RemoveCourseDialog
        open={removingAll}
        count={saved.length}
        name={head?.fullName ?? ''}
        onClose={() => setRemovingAll(false)}
        onRemove={() => {
          setRemovingAll(false)
          void removeCourseFiles(courseId).then(() => snack(t('storage.removed')))
        }}
      />
      <ForgetKept
        open={forgetting}
        courseId={courseId}
        onClose={() => setForgetting(false)}
        onForgotten={() => navigate('/courses', { replace: true })}
      />
    </>
  )
}

/** ⋮ → Delete what CampusPulse kept for this course (asks first: it can't be undone). */
function ForgetKept({
  open,
  courseId,
  onClose,
  onForgotten,
}: {
  open: boolean
  courseId: number
  onClose: () => void
  onForgotten: () => void
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const [busy, setBusy] = useState(false)
  const forget = async () => {
    setBusy(true)
    try {
      const answer = await api.DELETE('/me/campus-virtual/history/{courseId}', {
        params: { path: { courseId } },
      })
      if (!answer.response.ok) throw new Error(String(answer.response.status))
      await queryClient.invalidateQueries({ queryKey: cvCourseListKey })
      snack(t('course.history.forgotten'))
      onClose()
      onForgotten()
    } catch {
      snack(t('course.history.forgetFailed'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      variant="dialog"
      icon="delete"
      iconTone="error"
      title={t('course.history.forgetTitle')}
      description={t('course.history.forgetBody')}
    >
      <ModalActions>
        <Button variant="text" onClick={onClose} disabled={busy}>
          {t('course.history.keep')}
        </Button>
        <Button variant="danger" onClick={() => void forget()} loading={busy}>
          {t('course.history.forgetConfirm')}
        </Button>
      </ModalActions>
    </Modal>
  )
}

function HistoryBanner({
  kept,
  pending,
  available,
}: {
  kept: string | null
  pending: boolean
  available: boolean
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  if (!available)
    return (
      <EmptyState icon="history" title={t('course.noAccess.title')}>
        {t('course.noAccess.none')}
      </EmptyState>
    )
  if (pending) return null
  return (
    <Banner tone="info" icon="history">
      {kept
        ? t('course.noAccess.kept', {
            date: format.custom(Date.parse(kept), {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }),
          })
        : t('course.noAccess.keptNoDate')}
    </Banner>
  )
}

/** A semester-2 course before it starts: what's there may be last year's. */
function NotStarted({ startDate, code }: { startDate: string | null; code: CvCourseCode }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const now = useMinute()
  const start = startDate ? Date.parse(startDate) : NaN
  if (Number.isNaN(start) || start <= now || !code.academic) return null
  return (
    <Banner tone="info" icon="schedule">
      {t('course.notStarted', { date: format.custom(start, { day: 'numeric', month: 'long' }) })}
    </Banner>
  )
}

type View = 'content' | 'grades'

function Body({
  courseId,
  code,
  contents,
  grades,
  history,
  twoColumns,
  phoneLike,
  compact,
  focus,
  detail,
  lastVisitAt,
}: {
  courseId: number
  code: string | null
  contents: CvContents
  grades: CvGrades | undefined
  history: boolean
  twoColumns: boolean
  phoneLike: boolean
  compact: boolean
  focus: ContentsFocus | null
  detail: Parameters<typeof StaffCard>[0]['course'] | null
  /** The visit before this one (what "new" is counted from). */
  lastVisitAt: string | null
}) {
  const { t } = useTranslation()
  const now = useMinute()
  const classes = useCourseClasses()
  const due = useCourseDue()
  const [view, setView] = useState<View>('content')
  const [focusNew, setFocusNew] = useState<ContentsFocus | null>(null)
  const coming = history ? [] : classes.of({ id: courseId, shortName: '', fullName: '' }, code)
  const dueOf = due.of
  const open: CvDue[] = useMemo(() => (history ? [] : dueOf(courseId)), [history, dueOf, courseId])
  const dueByCmid = useMemo(() => {
    const map = new Map<number, CvDue>()
    for (const item of open)
      if (item.deadline.cmid !== null && !map.has(item.deadline.cmid))
        map.set(item.deadline.cmid, item)
    return map
  }, [open])
  const fresh: CvItem[] = useMemo(
    () =>
      contents.sections.flatMap((section) => leavesOf(section.items)).filter((item) => item.isNew),
    [contents],
  )
  const gradesShown = grades?.available === true
  const empty = contents.sections.length === 0
  // Opened from its card, the page starts to grow with what is at its top; the sections (hundreds
  // of rows) are built between the frames, not before the first one (#217). Back to it, all of it
  // is there at once, so that it can return to where the student was.
  const navigation = useNavigationType()
  const [built, setBuilt] = useState(navigation === 'POP')
  useEffect(() => startTransition(() => setBuilt(true)), [])

  const sections = empty ? (
    <EmptyState icon="menuBook" title={t('course.emptyTitle')}>
      {t('course.empty')}
    </EmptyState>
  ) : (
    <Contents
      contents={contents}
      courseId={courseId}
      dueByCmid={dueByCmid}
      now={now}
      readOnly={history}
      wide={!phoneLike}
      sticky={compact}
      focus={focusNew ?? focus}
    />
  )
  // Coming after the page has begun to open, they fade in.
  const [late] = useState(!built)
  const content = !built ? null : late ? (
    <m.div
      className="flex min-w-0 flex-col gap-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={fade}
    >
      {sections}
    </m.div>
  ) : (
    sections
  )

  const upNext = history ? null : (
    <UpNext
      classes={coming}
      extraClasses={twoColumns ? 0 : 1}
      due={open[0] ?? null}
      fresh={fresh}
      lastVisitAt={lastVisitAt ? Date.parse(lastVisitAt) : null}
      now={now}
      campusNow={classes.now}
      onShowNew={() => fresh[0] && setFocusNew({ cmid: fresh[0].cmid })}
    />
  )

  // What was kept reads as one column: no classes or staff, its grades behind the switch.
  const side = twoColumns && !history
  // A panel closing gives the page its side column back: the panel's way back starts first, the cards
  // are built in the render after it.
  const cards = useDeferredValue(side)
  // One tree for both layouts (#191): only the grid and the side column change, so a panel docking
  // (which can narrow the page past two columns) keeps the content as it is instead of building it
  // all again.
  return (
    <div className={side ? 'grid grid-cols-[minmax(0,1fr)_360px] gap-8' : 'flex flex-col gap-4'}>
      <div className="flex min-w-0 flex-col gap-4">
        {upNext}
        {!history && <AnnouncementsRow courseId={courseId} enabled />}
        {!side && !history && !phoneLike && <SignupsCard courseId={courseId} enabled />}
        {!side && gradesShown && grades && (
          <Segmented
            label={t('course.view.label')}
            value={view}
            onChange={setView}
            options={[
              { value: 'content', label: t('course.view.content') },
              { value: 'grades', label: t('course.view.grades') },
            ]}
          />
        )}
        {!side && view === 'grades' && grades && gradesShown ? (
          <GradeList grades={grades} readOnly={history} />
        ) : (
          content
        )}
        {/* On the phone the sign-ups come after the content (courses-ux/02 §2.2). */}
        {built && !history && phoneLike && <SignupsCard courseId={courseId} enabled />}
      </div>
      {side && (
        <aside className="flex flex-col gap-6" aria-label={t('course.side')}>
          {cards && (
            <>
              <NextClasses classes={coming} campusNow={classes.now} />
              <SignupsCard courseId={courseId} enabled />
              {detail && <StaffCard course={detail} />}
              {gradesShown && grades && <GradesCard grades={grades} courseId={courseId} />}
            </>
          )}
        </aside>
      )}
    </div>
  )
}

function BodySkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3 pt-2">
      <Skeleton className="h-24 rounded-lg-inc" />
      <Skeleton className="h-10 w-full rounded-full" />
      {[0, 1, 2].map((section) => (
        <div key={section} className="flex flex-col gap-0.5">
          <Skeleton className="mb-2 h-5 w-48" />
          <Skeleton className="h-16 rounded-t-lg-inc rounded-b-xs" />
          <Skeleton className="h-16 rounded-xs" />
          <Skeleton className="h-16 rounded-t-xs rounded-b-lg-inc" />
        </div>
      ))}
    </div>
  )
}
