import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']
export type CvAttendance = Schemas['CampusVirtualAttendanceActivity']
export type CvAttendanceSessions = Schemas['CampusVirtualAttendanceSessions']
export type CvAttendanceSession = Schemas['CampusVirtualAttendanceSession']
export type CvAttendanceNotice = Schemas['CampusVirtualAttendanceNotice']

const root = 'campusVirtual'
export const cvAttendanceKey = (cmid: number) => [root, 'attendance', cmid] as const

/**
 * `GET /me/campus-virtual/attendance/{cmid}` (api #106): its name and the student's attendance
 * grade. Opens nothing on Campus Virtual (opening can mark the student: `openAttendance`).
 */
export function useCvAttendance(cmid: number, enabled = true) {
  return useQuery({
    queryKey: cvAttendanceKey(cmid),
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/attendance/{cmid}', {
          params: { path: { cmid } },
          signal,
        }),
      ),
  })
}

/**
 * Opens the attendance as the Moodle app does (a write: a session set to mark the student on
 * opening marks them): the sessions around now, the summary. Never kept as a saved copy.
 */
export async function openAttendance(cmid: number) {
  return unwrap(
    await api.POST('/me/campus-virtual/attendance/{cmid}/sessions', {
      params: { path: { cmid } },
      body: { confirm: true },
    }),
  )
}

/** Marks the student in a session: the attendance as Moodle shows it after. */
export async function markAttendance(
  cmid: number,
  sessionId: number,
  statusId: number,
  password: string | null,
) {
  return unwrap(
    await api.POST('/me/campus-virtual/attendance/{cmid}/sessions/{sessionId}', {
      params: { path: { cmid, sessionId } },
      body: { statusId, password, confirm: true },
    }),
  )
}
