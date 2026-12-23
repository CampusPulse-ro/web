import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { afterWrite, type Counted } from './once'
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

/** How many entries the student has, read now: one more means that one arrived. */
export async function countEntries(cmid: number): Promise<Counted> {
  const database = unwrap(
    await api.GET('/me/campus-virtual/databases/{cmid}', { params: { path: { cmid } } }),
  )
  queryClient.setQueryData(cvDatabaseKey(cmid), database)
  return { count: database.myEntries }
}

/** The entries as they are now, after one was added. */
export const refreshDatabase = (cmid: number) =>
  void queryClient.invalidateQueries({ queryKey: cvDatabaseKey(cmid) })

/** Adds the student's entry (can't be undone here): the entry read again. */
export async function addDatabaseEntry(cmid: number, values: CvDatabaseValueInput[]) {
  return afterWrite(
    await api.POST('/me/campus-virtual/databases/{cmid}/entries', {
      params: { path: { cmid } },
      body: { values, confirm: true },
    }),
    () => refreshDatabase(cmid),
  )
}
