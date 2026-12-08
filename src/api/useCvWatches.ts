import { ApiError, api, unwrap } from './client'
import { queryClient } from './queryClient'
import type { components } from './schema'
import { cvChoiceKey } from './useCvForums'
import { cvQuizKey } from './useCvQuizzes'

type Schemas = components['schemas']
export type CvWatch = Schemas['CampusVirtualWatchItem']
export type CvWatchKind = Schemas['CampusVirtualWatchKind']

/**
 * The reads that say whether an opening is watched (`watched`, api #102): the quiz, the choice,
 * and the sign-ups lists. A change here is written into them at once.
 */
function markWatched(cmid: number, kind: CvWatchKind, watched: boolean) {
  if (kind === 'quizOpens')
    queryClient.setQueryData<{ watched: boolean }>(cvQuizKey(cmid), (quiz) =>
      quiz ? { ...quiz, watched } : quiz,
    )
  else
    queryClient.setQueryData<{ watched: boolean }>(cvChoiceKey(cmid), (choice) =>
      choice ? { ...choice, watched } : choice,
    )
  queryClient.setQueriesData<{ items: { cmid: number; watched: boolean }[] }>(
    { queryKey: ['campusVirtual', 'signups'] },
    (list) =>
      list
        ? {
            ...list,
            items: list.items.map((item) => (item.cmid === cmid ? { ...item, watched } : item)),
          }
        : list,
  )
}

/** Remind me: the API checks it against a fresh read (409 with a reason when there's nothing to wait for). */
export async function watchActivity(cmid: number, kind: CvWatchKind) {
  const watch = unwrap(await api.POST('/me/campus-virtual/watches', { body: { cmid, kind } }))
  markWatched(cmid, kind, true)
  return watch
}

/** Don't remind me (204 also when it wasn't watched). */
export async function unwatchActivity(cmid: number, kind: CvWatchKind) {
  unwrap(await api.DELETE('/me/campus-virtual/watches', { params: { query: { cmid, kind } } }))
  markWatched(cmid, kind, false)
}

/** Why a watch was refused: open already (or no opening time), closed, or too many watches. */
export function watchRefusalOf(error: unknown): 'open' | 'closed' | 'limit' | null {
  if (!(error instanceof ApiError) || error.type !== 'campus-virtual-watch-refused') return null
  const reason = (error.body as { reason?: string } | null)?.reason
  return reason === 'open' || reason === 'closed' || reason === 'limit' ? reason : null
}
