/** What a list without a deadline in it says: that there is `nothing` (both the student's own and Campus
 * Virtual's were just read), only that nothing was in what was `saved`, only that there are none of the
 * student's `own` (Campus Virtual couldn't be read; `unlinked`: no UPT account to read it with), or not
 * yet anything: one is `waiting`, or the student's own couldn't be read (`unknown`). */
export type Emptiness = 'nothing' | 'saved' | 'own' | 'unlinked' | 'waiting' | 'unknown'

interface Query {
  data: unknown
  isError: boolean
  dataUpdatedAt: number
  fetchStatus: string
}

/** A copy this old that is being read again, or can't be, isn't what is there now. */
const OLD_AFTER_MS = 60 * 60_000

function howRead(query: Query, now: number): 'now' | 'saved' | 'waiting' | 'missing' {
  if (query.data === undefined) return query.isError ? 'missing' : 'waiting'
  if (query.isError) return 'saved'
  if (query.fetchStatus === 'idle' || now - query.dataUpdatedAt < OLD_AFTER_MS) return 'now'
  return query.fetchStatus === 'paused' ? 'saved' : 'waiting'
}

export function emptinessOf(
  own: Query,
  cv: Query | 'unlinked' | 'notConnected',
  now: number,
): Emptiness {
  const mine = howRead(own, now)
  const theirs = typeof cv === 'string' ? cv : howRead(cv, now)
  if (mine === 'missing') return 'unknown'
  if (mine === 'waiting' || theirs === 'waiting') return 'waiting'
  if (mine === 'saved' || theirs === 'saved') return 'saved'
  if (theirs === 'unlinked') return 'unlinked'
  return theirs === 'now' ? 'nothing' : 'own'
}
