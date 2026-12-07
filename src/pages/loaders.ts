import { activityViewLoader } from '../activities/activityViewLoader'
import { hasPdfCopies } from '../files/device'

/**
 * Pages loaded on demand, each in a chunk of its own: everything but the first screens (the
 * landing, sign-in, Today and Campus Virtual's answer). `lazy.tsx` turns them into components;
 * `warmPages` fetches them in idle time once the app has started, so moving to one rarely waits.
 */
export const pageLoaders = {
  week: () => import('./WeekPage'),
  deadlines: () => import('./DeadlinesPage'),
  courses: () => import('./CoursesPage'),
  messages: () => import('./MessagesPage'),
  course: () => import('./CoursePage'),
  profile: () => import('./ProfilePage'),
  setup: () => import('./SetupPage'),
  privacy: () => import('./PrivacyPage'),
  accountDeletion: () => import('./AccountDeletionPage'),
  notFound: () => import('./NotFoundPage'),
  // Not a page, but as big: what a panel shows (`ActivityViewLazy.tsx`).
  activity: activityViewLoader,
}

/** Fetches the on-demand pages when the browser is idle. */
export function warmPages() {
  // Safari has no requestIdleCallback: a moment after start instead.
  const idle = (run: () => void) =>
    typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(run)
      : setTimeout(run, 2000)
  idle(() => {
    for (const load of Object.values(pageLoaders)) void load().catch(() => undefined)
    // PDFs on the device open offline too: their viewer comes ahead (about 1 MB, only then).
    if (hasPdfCopies())
      void import('../files/viewers/pdfjs').then((m) => m.loadPdfJs()).catch(() => undefined)
  })
}
