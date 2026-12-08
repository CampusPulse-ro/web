import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { queryClient } from './queryClient'
import type { components } from './schema'

type Schemas = components['schemas']
export type CvDatabase = Schemas['CampusVirtualDatabase']
export type CvDatabaseField = Schemas['CampusVirtualDatabaseField']
export type CvDatabaseEntry = Schemas['CampusVirtualDatabaseEntry']
export type CvDatabaseValue = Schemas['CampusVirtualDatabaseValue']
export type CvDatabaseValueInput = Schemas['CampusVirtualDatabaseValueInput']

const root = 'campusVirtual'
export const cvDatabaseKey = (cmid: number) => [root, 'database', cmid] as const

/** `GET /me/campus-virtual/databases/{cmid}` (api #107): its fields, whether the student can add
 * an entry (and why not), their entry counts and limits. */
export function useCvDatabase(cmid: number, enabled = true) {
  return useQuery({
    queryKey: cvDatabaseKey(cmid),
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/databases/{cmid}', {
          params: { path: { cmid } },
          signal,
        }),
      ),
  })
}

/** A page (from 1) of entries, 20 at a time, with the total. */
export function useCvDatabaseEntries(cmid: number, page: number) {
  return useQuery({
    queryKey: [...cvDatabaseKey(cmid), 'entries', page],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/databases/{cmid}/entries', {
          params: { path: { cmid }, query: { page } },
          signal,
        }),
      ),
  })
}

/** Adds the student's entry (can't be undone here): the entry read again. */
export async function addDatabaseEntry(cmid: number, values: CvDatabaseValueInput[]) {
  const entry = unwrap(
    await api.POST('/me/campus-virtual/databases/{cmid}/entries', {
      params: { path: { cmid } },
      body: { values, confirm: true },
    }),
  )
  void queryClient.invalidateQueries({ queryKey: cvDatabaseKey(cmid) })
  return entry
}
