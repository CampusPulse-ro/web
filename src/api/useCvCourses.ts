import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiBase } from '../config'
import { api, ApiError, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']
/** The student's courses as the list shows them: the academic year, their study year, groups. */
export type CvCourseList = Schemas['CampusVirtualCourseList']
export type CvCourseGroup = Schemas['CampusVirtualCourseGroup']
export type CvCourseSummary = Schemas['CampusVirtualCourseSummary']
export type CvCourseCode = Schemas['CampusVirtualCourseCode']
/** A course's header and its teaching staff. */
export type CvCourseDetail = Schemas['CampusVirtualCourseDetail']
export type CvStaffMember = Schemas['CampusVirtualStaffMember']
export type CvStaffRole = Schemas['CampusVirtualStaffRole']
/** A course's sections and items, arranged by part, by week, or as on Campus Virtual. */
export type CvContents = Schemas['CampusVirtualContents']
export type CvSection = Schemas['CampusVirtualSection']
export type CvItem = Schemas['CampusVirtualItem']
export type CvPart = Schemas['CampusVirtualPart']
export type CvLink = Schemas['CampusVirtualLink']
export type CvGrades = Schemas['CampusVirtualGrades']
export type CvGradeCategory = Schemas['CampusVirtualGradeCategory']
export type CvGradeItem = Schemas['CampusVirtualGradeItem']
export type CvGradeValue = Schemas['CampusVirtualGradeValue']
export type CvSearchResult = Schemas['CampusVirtualSearchResult']
export type CvHistory = Schemas['CampusVirtualHistory']
export type CvKeptCourse = Schemas['CampusVirtualKeptCourse']
export type CvKeptCourseDetail = Schemas['CampusVirtualKeptCourseDetail']

const root = 'campusVirtual'
/** The whole list, groups and all (`useCvCourses` reads the same entry, flattened). */
export const cvCourseListKey = [root, 'courseList'] as const
export const cvCourseKey = (courseId: number) => [root, 'course', courseId] as const
export const cvContentsKey = (courseId: number) => [root, 'course', courseId, 'contents'] as const
export const cvGradesKey = (courseId: number) => [root, 'course', courseId, 'grades'] as const
export const cvHistoryKey = [root, 'history'] as const

/** The page was loaded with the browser's reload: that is how a student asks for what is there now. */
const [opened] =
  'getEntriesByType' in performance
    ? (performance.getEntriesByType('navigation') as PerformanceNavigationTiming[])
    : []
let wantsFresh = opened?.type === 'reload'

/** The next read of the list is Campus Virtual's own, not the copy the API keeps for ten minutes. */
export function readCoursesFresh() {
  wantsFresh = true
}

/**
 * The list, from the API's copy of the last ten minutes unless it was asked for on purpose: a reload,
 * a retry, a connection just made (api #210; four calls to Campus Virtual less). What is due is always
 * read.
 */
export async function fetchCvCourseList(signal?: AbortSignal): Promise<CvCourseList> {
  const query = wantsFresh ? {} : { fresh: false }
  try {
    const list = unwrap(await api.GET('/me/campus-virtual/courses', { params: { query }, signal }))
    wantsFresh = false
    return list
  } catch (error) {
    // The next one is the student's retry (or the page's, which had nothing to show).
    if (!signal?.aborted) wantsFresh = true
    throw error
  }
}

/**
 * `GET /me/campus-virtual/courses`: the student's courses in the groups the list shows (their
 * year's semesters, other years, faculty and administration, past years), each with its parsed
 * code, staff, what's due and what's new.
 */
export function useCvCourseList(enabled: boolean) {
  return useQuery({
    queryKey: cvCourseListKey,
    enabled,
    // Courses change a few times a semester; their counts (due, new) refresh with the page.
    staleTime: 60_000,
    // The list saved in this browser may be a minute old, and the API's copy it came from ten.
    refetchOnMount: () => (wantsFresh ? 'always' : true),
    queryFn: ({ signal }) => fetchCvCourseList(signal),
  })
}

/**
 * Campus Virtual no longer gives the student this course (410 `campus-virtual-no-access`), and
 * whether CampusPulse kept it. Null for any other answer.
 */
export function noAccessOf(error: unknown): { historyAvailable: boolean } | null {
  if (!(error instanceof ApiError) || error.type !== 'campus-virtual-no-access') return null
  const body = error.body as { historyAvailable?: unknown } | null
  return { historyAvailable: body?.historyAvailable === true }
}

/** `GET /me/campus-virtual/courses/{courseId}`: the header and the staff. */
export function useCvCourse(courseId: number, enabled = true) {
  return useQuery({
    queryKey: cvCourseKey(courseId),
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}', {
          params: { path: { courseId } },
          signal,
        }),
      ),
  })
}

/** `GET /me/campus-virtual/courses/{courseId}/contents`: sections, items, parts. */
export function useCvContents(courseId: number, enabled = true) {
  return useQuery({
    queryKey: cvContentsKey(courseId),
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}/contents', {
          params: { path: { courseId } },
          signal,
        }),
      ),
  })
}

/** `GET /me/campus-virtual/courses/{courseId}/grades`: categories, items, the course total. */
export function useCvGrades(courseId: number, enabled = true) {
  return useQuery({
    queryKey: cvGradesKey(courseId),
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}/grades', {
          params: { path: { courseId } },
          signal,
        }),
      ),
  })
}

/** `GET /me/campus-virtual/history`: past years CampusPulse kept, newest first. */
export function useCvHistory(enabled: boolean) {
  return useQuery({
    queryKey: cvHistoryKey,
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/campus-virtual/history', { signal })),
  })
}

/** `GET /me/campus-virtual/history/{courseId}`: a course as CampusPulse kept it, read-only. */
export function useCvKeptCourse(courseId: number, enabled: boolean) {
  return useQuery({
    queryKey: [...cvHistoryKey, courseId],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/history/{courseId}', {
          params: { path: { courseId } },
          signal,
        }),
      ),
  })
}

/**
 * `GET /me/campus-virtual/search?q=`: names of courses, sections, activities and files, and the
 * text of labels, over every course the student has. Not saved for offline (its own root); the
 * results of the last query stay on screen while the next one loads.
 */
export function useCvSearch(query: string, enabled: boolean) {
  const q = query.trim()
  return useQuery({
    queryKey: ['cvSearch', q],
    enabled: enabled && q.length >= 2,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/me/campus-virtual/search', { params: { query: { q } }, signal })),
  })
}

/** A section's part as the student set it (`null`: back to what its name says). */
export interface Retag {
  sectionId: number
  part: CvPart | null
}

/** The student's re-tags as they stand in these contents: section id → part. */
function retagsOf(contents: CvContents): Record<string, CvPart> {
  const parts: Record<string, CvPart> = {}
  const visit = (sections: CvSection[]) => {
    for (const section of sections) {
      if (section.retagged && section.part) parts[String(section.id)] = section.part
      visit(section.items.flatMap((item) => (item.subsection ? [item.subsection] : [])))
    }
  }
  visit(contents.sections)
  return parts
}

/** These contents with one section moved to another part, as the API will answer it. */
function withRetag(contents: CvContents, { sectionId, part }: Retag): CvContents {
  if (contents.mode !== 'parts' || part === null) return contents
  // The section and what it holds; a subsection follows unless its own name says its part.
  const move = (section: CvSection, inherited: boolean): CvSection => {
    const own = section.id === sectionId
    const takes = own || (inherited && section.partSource !== 'section')
    return {
      ...section,
      ...(takes ? { part, partSource: 'student' as const } : {}),
      ...(own ? { retagged: true } : {}),
      items: section.items.map((item) => ({
        ...item,
        ...(takes ? { part, partSource: 'student' as const, movedFrom: null } : {}),
        subsection: item.subsection ? move(item.subsection, takes) : null,
      })),
    }
  }
  return { ...contents, sections: contents.sections.map((section) => move(section, false)) }
}

/**
 * `PUT /me/campus-virtual/courses/{courseId}/section-parts`: says which part a section is, or
 * (`reset`) forgets every re-tag. Applied to the page at once, saved on our server for every
 * device, and the contents re-read after.
 */
export function useSetSectionParts(courseId: number) {
  const client = useQueryClient()
  const key = cvContentsKey(courseId)
  return useMutation({
    mutationFn: async (change: Retag | 'reset') => {
      const contents = client.getQueryData<CvContents>(key)
      const parts = change === 'reset' || !contents ? {} : retagsOf(contents)
      if (change !== 'reset') {
        if (change.part === null) delete parts[String(change.sectionId)]
        else parts[String(change.sectionId)] = change.part
      }
      return unwrap(
        await api.PUT('/me/campus-virtual/courses/{courseId}/section-parts', {
          params: { path: { courseId } },
          body: { parts },
        }),
      )
    },
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey: key })
      const before = client.getQueryData<CvContents>(key)
      if (before && change !== 'reset') client.setQueryData(key, withRetag(before, change))
      return { before }
    },
    onError: (_error, _change, context) => {
      if (context?.before) client.setQueryData(key, context.before)
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  })
}

/**
 * `POST /me/campus-virtual/courses/{courseId}/visits`: the student has looked at this course
 * (sent when they leave it, so what's new stays marked while they look). The list's "new" counts
 * and the course's own marks are read again afterwards.
 */
export function recordCourseVisit(courseId: number): Promise<void> {
  return api
    .POST('/me/campus-virtual/courses/{courseId}/visits', { params: { path: { courseId } } })
    .then(() => undefined)
}

/** A link to one of the student's Campus Virtual files that works without our token for a few
 * minutes (for an `img`): an absolute address. */
export function useCvFileLinks(fileIds: string[]) {
  const ids = [...new Set(fileIds)].sort()
  return useQuery({
    // Not saved (its own root): the links expire.
    queryKey: ['cvFileLinks', ids],
    enabled: ids.length > 0,
    staleTime: 4 * 60_000,
    gcTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const answer = unwrap(
        await api.POST('/me/campus-virtual/files/links', {
          body: { fileIds: ids.slice(0, 100) },
          signal,
        }),
      )
      const base = apiBase || window.location.origin
      return new Map(
        answer.links.map((link) => [
          link.fileId,
          new URL(link.url, base.endsWith('/') ? base : `${base}/`).toString(),
        ]),
      )
    },
  })
}
