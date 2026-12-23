/**
 * Lists the API keeps a copy of for a while: the courses, the announcements, the sign-ups (api #210,
 * #213, #219). A page that opens takes the copy, which is there at once (`fresh=false`). What the student
 * asks for on purpose is Campus Virtual's own: a reload of the page, a retry, the first lists after
 * connecting.
 */
const [opened] =
  'getEntriesByType' in performance
    ? (performance.getEntriesByType('navigation') as PerformanceNavigationTiming[])
    : []
let onPurpose = opened?.type === 'reload'
/** The lists read since then. */
const read = new Set<string>()
/** The ones to be read from Campus Virtual next, whatever came before. */
const wanted = new Set<string>()

const isWanted = (list: string) => wanted.has(list) || (onPurpose && !read.has(list))

/** Every list is read from Campus Virtual itself the next time. */
export function readAllFresh() {
  onPurpose = true
  read.clear()
}

/** This one is. */
export const readFresh = (list: string) => void wanted.add(list)

/** For its query: asked for on purpose, it is read however new the one saved in this browser is. */
export const keptOnMount = (list: string) => () => (isWanted(list) ? ('always' as const) : true)

/** Reads a list, with the parameter that says which copy will do. */
export async function readKept<T>(
  list: string,
  signal: AbortSignal | undefined,
  ask: (query: { fresh?: false }) => Promise<T>,
): Promise<T> {
  try {
    const answer = await ask(isWanted(list) ? {} : { fresh: false })
    wanted.delete(list)
    read.add(list)
    return answer
  } catch (error) {
    // The next one is the student's retry (or the page's, which had nothing to show).
    if (!signal?.aborted) wanted.add(list)
    throw error
  }
}
