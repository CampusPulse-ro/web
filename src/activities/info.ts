import { ApiError, type Deadline } from '../api/client'
import { queryClient } from '../api/queryClient'
import {
  cvDeadlinesKey,
  cvProblemOf,
  useCvActivity,
  useCvCourses,
  useCvDeadlines,
  type CvActivity,
  type CvCourseSummary,
  type CvDeadline,
  type CvProblem,
} from '../api/useCampusVirtualActivities'
import {
  cvCourseKey,
  cvCourseListKey,
  type CvContents,
  type CvCourseDetail,
  type CvCourseList,
  type CvItem,
} from '../api/useCvCourses'
import { useDeadlines } from '../api/useDeadlines'
import {
  conversationKey,
  personKey,
  useConversation,
  usePerson,
  type ChatConversation,
  type ChatConversationDetail,
  type ChatConversationKind,
  type ChatConversationPage,
  type ChatPerson,
  type ChatPersonDetail,
} from '../api/useCvChat'
import { cvDiscussionKey, useCvDiscussion, type CvDiscussion } from '../api/useCvForums'
import type { InfiniteData } from '@tanstack/react-query'
import { useAuth } from '../auth'
import i18n from '../i18n'
import { fileInfoOf, useRememberedFiles, type FileInfo } from '../files/meta'
import { shortCodeOf, type CourseRef } from './courseLook'
import { activityHint } from './hints'
import { kindOf, mainDate, materialKinds, type ActivityKind } from './kinds'
import { activityUrl } from './links'
import { parseRef, type PanelRef } from './refs'

/** What a panel's header, a shelf chip and the activity view know about a ref. */
export type PanelInfo =
  | {
      kind: 'cv'
      cmid: number
      title: string
      module: string
      activity: ActivityKind
      course: CourseRef | null
      deadline: CvDeadline
      /** Campus Virtual's own page for it (note 7). */
      cvUrl: string | null
      /** From what was kept when it opened: it isn't on the timeline now. */
      gone: boolean
      /** It has a date to show (due, closes, opens): course material has none. */
      dated: boolean
    }
  | { kind: 'own'; title: string; deadline: Deadline }
  | { kind: 'grades'; title: string; courseId: number; course: CourseRef | null }
  | { kind: 'file'; title: string; fileId: string; file: FileInfo | null; course: CourseRef | null }
  | { kind: 'news'; title: string; courseId: number | null; course: CourseRef | null }
  | { kind: 'conv'; title: string; id: string; conversationKind: ChatConversationKind | null }
  | { kind: 'dm'; title: string; userId: string }
  | { kind: 'discussion'; title: string; id: number; courseId: number | null }
  | { kind: 'notifications'; title: string }

export type InfoProblem = CvProblem | 'notLinked'

/** The deadline an activity is shown by: its due or closing date before an opening one. */
function pick(list: CvDeadline[] | undefined, cmid: number): CvDeadline | null {
  const matches = (list ?? []).filter((item) => item.cmid === cmid)
  return matches.find((item) => item.eventType !== 'open') ?? matches[0] ?? null
}

function cvInfo(deadline: CvDeadline, gone: boolean, dated = true): PanelInfo {
  return {
    kind: 'cv',
    cmid: deadline.cmid ?? 0,
    title: deadline.activityName || deadline.name,
    module: deadline.module,
    activity: kindOf(deadline.module),
    course: deadline.course ?? null,
    deadline,
    cvUrl: activityUrl({
      module: deadline.module,
      cmid: deadline.cmid,
      link: deadline.url,
      courseId: deadline.course?.id,
    }),
    gone,
    dated,
  }
}

/** A course as the cache knows it (its page's header, or the courses list), by id. */
function cachedCourse(courseId: number): CourseRef | null {
  const detail = queryClient.getQueryData<CvCourseDetail>(cvCourseKey(courseId))
  if (detail) return { id: detail.id, shortName: detail.shortName, fullName: detail.fullName }
  const course = queryClient
    .getQueryData<CvCourseList>(cvCourseListKey)
    ?.groups.flatMap((group) => group.courses)
    .find((item) => item.id === courseId)
  return course ? { id: course.id, shortName: course.shortName, fullName: course.fullName } : null
}

/** A file, as this tab last saw it named (a row, an activity, a search result). */
function fileInfo(fileId: string): PanelInfo {
  const file = fileInfoOf(fileId)
  return {
    kind: 'file',
    title: file?.name ?? i18n.t('file.untitled'),
    fileId,
    file,
    course: file?.courseId ? cachedCourse(file.courseId) : null,
  }
}

/** A course's grades: "DSA grades" once the course is known. */
function gradesInfo(courseId: number, course: CourseRef | null): PanelInfo {
  const title = course
    ? i18n.t('grades.titleOf', { course: shortCodeOf(course) })
    : i18n.t('grades.title')
  return { kind: 'grades', title, courseId, course }
}

/** A conversation, named as the cache knows it (its own page, else a list's row). */
function convInfo(id: string, conversation: ChatConversation | null): PanelInfo {
  const known =
    conversation ??
    queryClient.getQueryData<InfiniteData<ChatConversationDetail>>(conversationKey(id))?.pages[0]
      ?.conversation ??
    queryClient
      .getQueriesData<InfiniteData<ChatConversationPage>>({
        queryKey: ['campusVirtual', 'conversations'],
      })
      .flatMap(([, data]) => data?.pages ?? [])
      .flatMap((page) => page.conversations)
      .find((c) => c.id === id) ??
    null
  const title = known
    ? known.kind === 'self'
      ? i18n.t('msg.notesToSelf')
      : known.title || i18n.t('msg.untitled')
    : i18n.t('msg.conversation')
  return { kind: 'conv', title, id, conversationKind: known?.kind ?? null }
}

/** The conversation with a person who may have none yet. */
function dmInfo(userId: string, person: ChatPersonDetail | null): PanelInfo {
  const name =
    person?.person.fullName ??
    queryClient.getQueryData<ChatPersonDetail>(personKey(userId))?.person.fullName ??
    queryClient
      .getQueriesData<ChatPerson[]>({ queryKey: ['campusVirtual', 'people'] })
      .flatMap(([, data]) => data ?? [])
      .find((p) => p.id === userId)?.fullName
  return { kind: 'dm', title: name ?? i18n.t('msg.conversation'), userId }
}

function discussionInfo(id: number, discussion: CvDiscussion | null): PanelInfo {
  const known = discussion ?? queryClient.getQueryData<CvDiscussion>(cvDiscussionKey(id)) ?? null
  return {
    kind: 'discussion',
    title: known?.name ?? i18n.t('forum.discussion'),
    id,
    courseId: known?.courseId ?? null,
  }
}

/** Announcements: "Announcements", or "DSA announcements" once the course is known. */
function newsInfo(courseId: number | null, course: CourseRef | null): PanelInfo {
  const title =
    courseId === null
      ? i18n.t('news.title')
      : course
        ? i18n.t('news.titleOf', { course: shortCodeOf(course) })
        : i18n.t('news.title')
  return { kind: 'news', title, courseId, course }
}

/** An item of a course page loaded in this tab (its contents), as a deadline-shaped record. */
function fromContents(
  cmid: number,
): { deadline: CvDeadline; item: CvItem; courseId: number } | null {
  for (const [key, contents] of queryClient.getQueriesData<CvContents>({
    queryKey: ['campusVirtual', 'course'],
  })) {
    if (key[3] !== 'contents' || !contents) continue
    const item = findItem(contents, cmid)
    if (!item) continue
    const course = cachedCourse(contents.courseId)
    const date = mainDate(item.dates)
    return {
      item,
      courseId: contents.courseId,
      deadline: {
        id: -cmid,
        name: item.name,
        activityName: item.name,
        module: item.modName,
        cmid,
        eventType: date?.eventType ?? 'other',
        dueAt: date?.at ?? contents.takenAt,
        overdue: false,
        url: item.cvUrl,
        course: course ?? { id: contents.courseId, shortName: '', fullName: '' },
        actionName: null,
        // Not known here: the assignment's panel reads it.
        extensionDue: null,
      },
    }
  }
  return null
}

/**
 * A file, folder or link as a loaded course page has it, in the shape of its activity: all there
 * is to show it, but a description. Null for the rest, whose text only the activity has.
 */
export function listedMaterial(cmid: number): CvActivity | null {
  const found = fromContents(cmid)
  if (!found || !['resource', 'folder', 'url'].includes(found.item.modName)) return null
  const { item, courseId } = found
  const { modName, name, available, restriction, dates, files, link, cvUrl } = item
  return {
    cmid,
    courseId,
    modName,
    name,
    available,
    restriction,
    dates,
    descriptionHtml: '',
    pageHtml: null,
    files,
    link,
    cvUrl,
  }
}

function findItem(contents: CvContents, cmid: number): CvItem | null {
  const visit = (items: CvItem[]): CvItem | null => {
    for (const item of items) {
      if (item.cmid === cmid) return item
      const inner = item.subsection ? visit(item.subsection.items) : null
      if (inner) return inner
    }
    return null
  }
  for (const section of contents.sections) {
    const found = visit(section.items)
    if (found) return found
  }
  return null
}

/** Whether an activity has dates worth a due line: not the course's material. */
const isDated = (module: string, dates: number) => !materialKinds.has(kindOf(module)) && dates > 0

/**
 * A ref's info from what is already loaded (no request): for a snackbar or announcement that
 * names a panel outside a component.
 */
export function cachedPanelInfo(ref: PanelRef): PanelInfo | null {
  const parsed = parseRef(ref)
  if (!parsed) return null
  if (parsed.kind === 'grades') return gradesInfo(parsed.courseId, cachedCourse(parsed.courseId))
  if (parsed.kind === 'file') return fileInfo(parsed.fileId)
  if (parsed.kind === 'news')
    return newsInfo(
      parsed.courseId,
      parsed.courseId === null ? null : cachedCourse(parsed.courseId),
    )
  if (parsed.kind === 'conv') return convInfo(parsed.id, null)
  if (parsed.kind === 'dm') return dmInfo(parsed.userId, null)
  if (parsed.kind === 'discussion') return discussionInfo(parsed.id, null)
  if (parsed.kind === 'notifications')
    return { kind: 'notifications', title: i18n.t('notif.title') }
  if (parsed.kind === 'deadline') {
    const own = queryClient
      .getQueryData<Deadline[]>(['me', 'deadlines'])
      ?.find((item) => item.id === parsed.id)
    return own ? { kind: 'own', title: own.title, deadline: own } : null
  }
  const found = pick(queryClient.getQueryData<CvDeadline[]>(cvDeadlinesKey), parsed.cmid)
  if (found) return cvInfo(found, false)
  const hint = activityHint(parsed.cmid)
  if (hint) return cvInfo(hint, true)
  const listed = fromContents(parsed.cmid)
  return listed
    ? cvInfo(listed.deadline, false, isDated(listed.item.modName, listed.item.dates.length))
    : null
}

/**
 * An activity that isn't on the timeline (handed in, nothing to do, or opened from a link) as a
 * deadline-shaped record, from `GET /me/campus-virtual/activities/{cmid}`: the date that matters
 * and what it means, by its kind (`mainDate`; an assignment's own dates come from its rules).
 */
function fromActivity(activity: CvActivity, courses: CvCourseSummary[] | undefined): CvDeadline {
  const course = courses?.find((item) => item.id === activity.courseId)
  const date = mainDate(activity.dates)
  return {
    id: -activity.cmid,
    name: activity.name,
    activityName: activity.name,
    module: activity.modName,
    cmid: activity.cmid,
    eventType: date?.eventType ?? 'other',
    dueAt: date?.at ?? new Date().toISOString(),
    overdue: false,
    url: activity.cvUrl,
    course: {
      id: activity.courseId,
      shortName: course?.shortName ?? '',
      fullName: course?.fullName ?? '',
    },
    actionName: null,
    extensionDue: null,
  }
}

/**
 * A ref's info, loading what it needs: the student's own deadlines, or Campus Virtual's timeline
 * (what a panel opened from it was found by); off the timeline, what this tab kept when it showed
 * it, else the activity itself. `problem` says why Campus Virtual can't answer; `missing`, that
 * nothing has it (deleted, hidden).
 */
export function usePanelInfo(ref: PanelRef) {
  const parsed = parseRef(ref)
  useRememberedFiles()
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const own = useDeadlines()
  const cv = useCvDeadlines(linked && parsed?.kind === 'cm')
  const cmid = parsed?.kind === 'cm' ? parsed.cmid : -1
  const problem: InfoProblem | null = !linked ? 'notLinked' : cvProblemOf(cv.error)
  // Without a connection (never made, or the student disconnected) nothing saved from it shows;
  // an expired one or Campus Virtual not answering still shows the saved copy, with its notice.
  const usable = parsed?.kind === 'cm' && problem !== 'notLinked' && problem !== 'notConnected'
  const found = usable ? pick(cv.data, cmid) : null
  const hint = usable && !found ? activityHint(cmid) : null
  // Opened from a course page: its contents already name it.
  const listed = usable && !found && !hint ? fromContents(cmid) : null
  const offTimeline = usable && cv.isSuccess && !found && !hint
  const activity = useCvActivity(cmid, offTimeline)
  const conversation = useConversation(parsed?.kind === 'conv' ? parsed.id : null)
  const person = usePerson(parsed?.kind === 'dm' ? parsed.userId : null)
  const discussion = useCvDiscussion(
    parsed?.kind === 'discussion' ? parsed.id : 0,
    parsed?.kind === 'discussion',
  )
  const courses = useCvCourses(
    (offTimeline && !listed) ||
      parsed?.kind === 'grades' ||
      (parsed?.kind === 'news' && parsed.courseId !== null),
  )

  if (parsed?.kind === 'grades') {
    const course = courses.data?.find((item) => item.id === parsed.courseId)
    return {
      info: gradesInfo(
        parsed.courseId,
        course
          ? { id: course.id, shortName: course.shortName, fullName: course.fullName }
          : cachedCourse(parsed.courseId),
      ),
      pending: false,
      problem: !linked ? ('notLinked' as InfoProblem) : null,
      missing: false,
      query: cv,
    }
  }
  if (
    parsed?.kind === 'conv' ||
    parsed?.kind === 'dm' ||
    parsed?.kind === 'discussion' ||
    parsed?.kind === 'notifications'
  )
    return {
      info:
        parsed.kind === 'conv'
          ? convInfo(parsed.id, conversation.data?.pages[0]?.conversation ?? null)
          : parsed.kind === 'dm'
            ? dmInfo(parsed.userId, person.data ?? null)
            : parsed.kind === 'discussion'
              ? discussionInfo(parsed.id, discussion.data ?? null)
              : ({ kind: 'notifications', title: i18n.t('notif.title') } as PanelInfo),
      pending: false,
      problem: !linked ? ('notLinked' as InfoProblem) : null,
      missing: false,
      query: cv,
    }
  if (parsed?.kind === 'news') {
    const course =
      parsed.courseId === null ? null : courses.data?.find((item) => item.id === parsed.courseId)
    return {
      info: newsInfo(
        parsed.courseId,
        course
          ? { id: course.id, shortName: course.shortName, fullName: course.fullName }
          : parsed.courseId === null
            ? null
            : cachedCourse(parsed.courseId),
      ),
      pending: false,
      problem: !linked ? ('notLinked' as InfoProblem) : null,
      missing: false,
      query: cv,
    }
  }
  if (parsed?.kind === 'file')
    return {
      info: fileInfo(parsed.fileId),
      pending: false,
      problem: !linked ? ('notLinked' as InfoProblem) : null,
      missing: false,
      query: cv,
    }
  if (parsed?.kind === 'deadline') {
    const deadline = own.data?.find((item) => item.id === parsed.id) ?? null
    return {
      info: deadline ? ({ kind: 'own', title: deadline.title, deadline } as PanelInfo) : null,
      pending: own.isPending,
      // Not loaded is a problem to retry, not "missing" (#115).
      problem: (own.isError && !own.data ? 'failed' : null) as InfoProblem | null,
      missing: false,
      query: own,
    }
  }
  const material = (module: string) => materialKinds.has(kindOf(module))
  const info = found
    ? cvInfo(found, false)
    : hint
      ? cvInfo(hint, true)
      : listed
        ? cvInfo(listed.deadline, false, isDated(listed.item.modName, listed.item.dates.length))
        : activity.data
          ? cvInfo(
              fromActivity(activity.data, courses.data),
              !material(activity.data.modName),
              isDated(activity.data.modName, activity.data.dates.length),
            )
          : null
  // Off the timeline it is read itself: when that fails, why, not that it is gone (only "not found"
  // says so).
  const { error } = activity
  const unread =
    !info && error !== null && !(error instanceof ApiError && [404, 410].includes(error.status))
  return {
    info,
    pending: linked && (cv.isPending || (offTimeline && activity.isPending)) && !hint && !listed,
    problem: problem ?? (unread ? cvProblemOf(error) : null),
    missing: cv.isSuccess && !info && !activity.isPending && !unread,
    query: unread ? activity : cv,
  }
}
