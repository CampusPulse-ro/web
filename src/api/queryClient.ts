import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './client'
import { noticeComingBack, whenOld } from './comingBack'

/** How long a saved answer stays usable offline: a week covers a long weekend without signal. */
export const OFFLINE_FOR_MS = 7 * 24 * 60 * 60_000

/**
 * Caches what the API returns and tracks loading and error states for every screen
 * (TanStack Query). One instance for the whole app, provided in `main.tsx`. Part of it is also
 * saved in this browser (`savedCache.ts`).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // One quick retry for network errors and 5xx; a 4xx won't change by asking again.
      retry: (failures, error) =>
        failures < 1 && !(error instanceof ApiError && error.status < 500),
      staleTime: 30_000,
      refetchOnWindowFocus: whenOld,
      // Kept in memory as long as the saved copy is kept, or it would be dropped from it early.
      gcTime: OFFLINE_FOR_MS,
    },
    mutations: {
      // Offline, a change fails at once and says so, instead of waiting (with its spinner) until
      // the connection comes back.
      networkMode: 'always',
    },
  },
})

noticeComingBack()
