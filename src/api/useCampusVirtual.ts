import { useMutation, useQuery } from '@tanstack/react-query'
import { api, unwrap, type CampusVirtualStatus } from './client'
import { queryClient } from './queryClient'
import { readCoursesFresh } from './useCvCourses'

export const campusVirtualKey = ['campusVirtual'] as const

/** What the API answers for an account without a connection. */
export const notConnected: CampusVirtualStatus = {
  status: 'notConnected',
  connected: false,
  moodleUser: null,
  connectedAt: null,
  expiresAt: null,
  refusedAt: null,
}

/**
 * `GET /me/campus-virtual`: the student's Campus Virtual connection (CampusPulse-ro/api#86):
 * connected, not connected, or `reconnect` (Campus Virtual stopped accepting it). Never the token.
 * Only asked with UPT linked: Campus Virtual connects through it. Read again whenever a screen
 * shows it (the API answers from its database, without calling Campus Virtual): it changes behind
 * this tab's back (another device connects, Campus Virtual refuses the token), and a saved copy
 * shows meanwhile.
 */
export function useCampusVirtual(enabled: boolean) {
  return useQuery({ queryKey: campusVirtualKey, enabled, queryFn: readStatus, staleTime: 0 })
}

async function readStatus({ signal }: { signal?: AbortSignal }): Promise<CampusVirtualStatus> {
  return unwrap(await api.GET('/me/campus-virtual', { signal }))
}

/** The connection as the API has it now (not a cached copy), and into the cache. */
export function fetchCampusVirtual(): Promise<CampusVirtualStatus> {
  return queryClient.fetchQuery({ queryKey: campusVirtualKey, queryFn: readStatus, staleTime: 0 })
}

/**
 * `PUT /me/campus-virtual`: hands the token from Moodle's launch to the API, which checks it with
 * Campus Virtual and keeps it encrypted; the new connection then shows everywhere. A plain call,
 * not a mutation, so the token isn't kept in the query client's memory as a mutation's variables.
 */
export async function connectCampusVirtual(token: string): Promise<CampusVirtualStatus> {
  const status = unwrap(await api.PUT('/me/campus-virtual', { body: { token } }))
  queryClient.setQueryData(campusVirtualKey, status)
  readCoursesFresh()
  return status
}

/** `DELETE /me/campus-virtual`: the API deletes the token it kept. */
export function useDisconnectCampusVirtual() {
  return useMutation({
    mutationFn: async () => {
      unwrap(await api.DELETE('/me/campus-virtual'))
      queryClient.setQueryData(campusVirtualKey, notConnected)
    },
  })
}
