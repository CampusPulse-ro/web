/**
 * The timetable's data, one TanStack Query hook per endpoint (CONTRIBUTING.md). What belongs to
 * the student sits under `['me', …]` (saved for offline with the rest of the account, and
 * refreshed together after setup); the semester and the programmes are the same for everyone.
 */
import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { useCallback } from 'react'
import { api, unwrap } from '../api/client'
import { queryClient } from '../api/queryClient'
import type { components } from '../api/schema'
import { addDays, BLOCK_DAYS, blocksCovering } from './dates'
import { importedAt, toPickAgain } from './loaded'

type Schemas = components['schemas']
export type ActivityKind = Schemas['ActivityKind']
export type CalendarName = Schemas['CalendarNameResponse']
export type ChoiceSubject = Schemas['ChoiceSubjectResponse']
export type DayOfWeek = Schemas['DayOfWeek']
export type OfferedSlot = Schemas['OfferedSlotResponse']
export type Occurrence = Schemas['OccurrenceResponse']
export type Programme = Schemas['ProgrammeResponse']
export type Semester = Schemas['SemesterResponse']
export type StudentSettings = Schemas['StudentSettingsResponse']
export type StudentSubject = Schemas['StudentSubjectResponse']
export type StudyGroup = Schemas['StudyGroupResponse']
export type SubjectToPick = Schemas['SubjectToPick']
export type TimetableNote = Schemas['TimetableNoteResponse']
type TimetableBlock = Schemas['TimetableResponse']

const hour = 60 * 60_000

const settingsQuery = queryOptions({
  queryKey: ['me', 'settings'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/me/settings', { signal })),
})

/** `GET /me/settings`: the student's study group, whether it still applies, and what the semesters need. */
export const useSettings = () => useQuery(settingsQuery)

/** The settings as they are now, for something that may be newer than the ones read. */
export const fetchSettings = () => queryClient.fetchQuery({ ...settingsQuery, staleTime: 0 })

/**
 * "There is none yet" changes the moment a semester's timetable is loaded, so it's asked again every
 * time a page needs it; and while it is, the page doesn't know yet, rather than saying "none" (#245).
 */
function askAgainWhenNone<T>(query: UseQueryResult<T>, none: (data: T) => boolean) {
  const asking = query.isFetching && query.data !== undefined && none(query.data)
  return asking ? { ...query, data: undefined, isPending: true } : query
}
const noSemester = (semester: Semester | null) => semester === null
const noProgrammes = (programmes: Programme[]) => programmes.length === 0

const semesterQuery = queryOptions({
  queryKey: ['semester', 'current'],
  queryFn: async ({ signal }) => {
    const result = await api.GET('/semesters/current', { signal })
    return result.response.status === 404 ? null : unwrap(result)
  },
  staleTime: ({ state }) => (state.data ? hour : 0),
})

/** `GET /semesters/current`; `null` when no semester has been imported yet (404). */
export const useSemester = () => askAgainWhenNone(useQuery(semesterQuery), noSemester)

/** The same outside a component; also `null` when it can't be read. */
export const fetchSemester = () => queryClient.fetchQuery(semesterQuery).catch(() => null)

/** `GET /timetable/programmes`: programmes → years → groups, this semester's or `semesterId`'s; empty
 * without a semester (404). */
export function useProgrammes(semesterId?: string) {
  const query = useQuery({
    queryKey: ['timetable', 'programmes', ...(semesterId ? [semesterId] : [])],
    queryFn: async ({ signal }) => {
      const result = await api.GET('/timetable/programmes', {
        params: { query: { semesterId } },
        signal,
      })
      return result.response.status === 404 ? [] : unwrap(result)
    },
    staleTime: ({ state }) => (state.data?.length ? hour : 0),
  })
  return askAgainWhenNone(query, noProgrammes)
}

/** `GET /timetable/groups/{id}/choices`: every subject of a group, how it's chosen, its offers. */
export function useGroupChoices(groupId: string | null | undefined) {
  return useQuery({
    queryKey: ['timetable', 'groups', groupId, 'choices'],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/timetable/groups/{id}/choices', {
          params: { path: { id: groupId ?? '' } },
          signal,
        }),
      ),
    enabled: Boolean(groupId),
    staleTime: hour,
  })
}

/** `GET /me/subjects`: the subjects the student chose, with the offered time picked for each. */
export function useMySubjects() {
  return useQuery({
    queryKey: ['me', 'subjects'],
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/subjects', { signal })),
  })
}

/**
 * The student's classes from `from` to `to` (campus dates, both included), from `GET
 * /me/timetable` in 4-week blocks (`blocksCovering`), merged. The API has already applied odd and
 * even weeks, holidays and the student's choices: the app never works weeks out itself.
 */
export function useMyTimetable(from: string, to: string, { enabled = true } = {}) {
  // Merged in `combine`, which TanStack Query runs again only when a block's result changes: the
  // same data object from one render to the next, so what pages work out from it (the week's
  // classes, the memoised calendar) isn't redone on every render (#131).
  const combine = useCallback(
    (results: UseQueryResult<TimetableBlock>[]) => {
      const loaded = results.flatMap((result) => (result.data ? [result.data] : []))
      const complete = loaded.length === results.length
      const occurrences = loaded
        .flatMap((block) => block.occurrences)
        .filter((occurrence) => occurrence.date >= from && occurrence.date <= to)
      const notes = loaded[0]?.notes ?? []
      return {
        /** Everything asked for is here (maybe from the saved copy). */
        data: complete ? { occurrences, notes } : undefined,
        /** The chosen subjects whose time an import took away: they aren't in it until it is picked again. */
        pickTimeAgain: toPickAgain(loaded),
        /** When the faculty's workbook with this day's classes was loaded; null: not said. */
        importedAt: (day: string) => importedAt(loaded, day),
        isPending: results.some((result) => result.isPending),
        isError: results.some((result) => result.isError),
        isFetching: results.some((result) => result.isFetching),
        fetchStatus: results.some((result) => result.fetchStatus === 'paused')
          ? ('paused' as const)
          : ('idle' as const),
        /** The oldest of the blocks, so "saved at" never claims more than it has. */
        dataUpdatedAt: complete ? Math.min(...results.map((result) => result.dataUpdatedAt)) : 0,
        refetch: () => Promise.all(results.map((result) => result.refetch())),
      }
    },
    [from, to],
  )
  return useQueries({
    queries: blocksCovering(from, to).map((start) => ({
      queryKey: ['me', 'timetable', start],
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<TimetableBlock> =>
        unwrap(
          await api.GET('/me/timetable', {
            params: { query: { from: start, to: addDays(start, BLOCK_DAYS - 1) } },
            signal,
          }),
        ),
      enabled,
    })),
    combine,
  })
}

export interface SubjectPick {
  subjectId: string
  /** The offered time chosen, or null for a subject with a fixed time. */
  offeredSlotId: string | null
}

/**
 * Saves the setup: the group first (subjects are checked against it), then each chosen subject,
 * then drops the ones turned off, and last that the semester's subjects are answered, also with none
 * chosen: until then the app asks. Then everything under `['me']` is read again.
 */
export function useSaveSetup() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      groupId,
      picks,
      drops,
      answers,
    }: {
      /** Null: it stays. A coming semester's group is kept for that semester alone. */
      groupId: string | null
      picks: SubjectPick[]
      drops: string[]
      /** The semester whose subjects step this was. */
      answers: string | null
    }) => {
      if (groupId) unwrap(await api.PUT('/me/settings', { body: { studyGroupId: groupId } }))
      for (const { subjectId, offeredSlotId } of picks) {
        unwrap(
          await api.PUT('/me/subjects/{subjectId}', {
            params: { path: { subjectId } },
            body: { offeredSlotId },
          }),
        )
      }
      for (const subjectId of drops) {
        unwrap(await api.DELETE('/me/subjects/{subjectId}', { params: { path: { subjectId } } }))
      }
      if (answers)
        unwrap(
          await api.PUT('/me/semesters/{semesterId}/subjects-answered', {
            params: { path: { semesterId: answers } },
          }),
        )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  })
}
