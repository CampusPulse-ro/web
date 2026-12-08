/**
 * Offline with nothing to show (#115): TanStack Query pauses a query that has never had data while
 * the device is offline (`isPending` and `fetchStatus === 'paused'`), and would otherwise keep a
 * skeleton up until it's back online.
 */
export function waitingOffline(query: { isPending: boolean; fetchStatus: string }): boolean {
  return query.isPending && query.fetchStatus === 'paused'
}
