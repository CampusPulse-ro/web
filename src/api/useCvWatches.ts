import { useQuery } from '@tanstack/react-query'
import { ApiError, api, unwrap } from './client'
import { queryClient } from './queryClient'
import type { components } from './schema'

type Schemas = components['schemas']
export type CvWatch = Schemas['CampusVirtualWatchItem']
export type CvWatchKind = Schemas['CampusVirtualWatchKind']
type CvWatchList = Schemas['CampusVirtualWatchList']

export const cvWatchesKey = ['campusVirtual', 'watches'] as const

/**
 * The openings the student asked to be reminded of (`GET /me/campus-virtual/watches`, api #100):
 * CampusPulse's own list, no call to Campus Virtual.
 */
export function useCvWatches(enabled = true) {
  return useQuery({
    queryKey: cvWatchesKey,
    enabled,
    staleTime: 60_000,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/campus-virtual/watches', { signal })),
  })
}

/** Whether this activity's opening is watched (null while the list isn't known). */
export function useWatched(cmid: number, kind: CvWatchKind, enabled = true): boolean | null {
  const watches = useCvWatches(enabled)
  if (!watches.data) return null
  return watches.data.items.some((watch) => watch.cmid === cmid && watch.kind === kind)
}

const same = (watch: CvWatch, cmid: number, kind: CvWatchKind) =>
  watch.cmid === cmid && watch.kind === kind

/** Remind me: the API checks it against a fresh read (409 with a reason when there's nothing to wait for). */
export async function watchActivity(cmid: number, kind: CvWatchKind) {
  const watch = unwrap(await api.POST('/me/campus-virtual/watches', { body: { cmid, kind } }))
  queryClient.setQueryData<CvWatchList>(cvWatchesKey, (list) =>
    list ? { items: [...list.items.filter((w) => !same(w, cmid, kind)), watch] } : list,
  )
  return watch
}

/** Don't remind me (204 also when it wasn't watched). */
export async function unwatchActivity(cmid: number, kind: CvWatchKind) {
  unwrap(await api.DELETE('/me/campus-virtual/watches', { params: { query: { cmid, kind } } }))
  queryClient.setQueryData<CvWatchList>(cvWatchesKey, (list) =>
    list ? { items: list.items.filter((w) => !same(w, cmid, kind)) } : list,
  )
}

/** Why a watch was refused: open already (or no opening time), closed, or too many watches. */
export function watchRefusalOf(error: unknown): 'open' | 'closed' | 'limit' | null {
  if (!(error instanceof ApiError) || error.type !== 'campus-virtual-watch-refused') return null
  const reason = (error.body as { reason?: string } | null)?.reason
  return reason === 'open' || reason === 'closed' || reason === 'limit' ? reason : null
}
