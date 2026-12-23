/**
 * A tab left open shows what was true when the student left it: a deadline may have moved since. So
 * what is on screen is read again when they come back to it, if it is older than `OLD_AFTER_MS`:
 * each read waits in the line every student shares at Campus Virtual, and switching windows for a
 * moment isn't a reason to join it.
 */
import { focusManager, type Query } from '@tanstack/react-query'

const OLD_AFTER_MS = 5 * 60_000

/** `refetchOnWindowFocus` of every query that doesn't say otherwise. */
export const whenOld = (query: Pick<Query, 'state'>) =>
  Date.now() - query.state.dataUpdatedAt > OLD_AFTER_MS

/**
 * For a read that says on Campus Virtual that the student has looked (`useOnShow`): made when they
 * open it or ask for it, never because the window or the connection came back, maybe with nobody
 * there. A first read that the connection stopped is still made.
 */
export const ONLY_WHEN_OPENED = {
  refetchOnWindowFocus: false,
  refetchOnReconnect: (query: Pick<Query, 'state'>) => query.state.data === undefined,
} as const

/** Coming back is the tab being shown again, and a window that stayed in sight (beside another one,
 * on a second screen) being used again after that long. */
export function noticeComingBack() {
  focusManager.setEventListener((comeBack) => {
    let left: number | null = null
    const onVisibility = () => comeBack()
    const onBlur = () => (left = Date.now())
    const onFocus = () => {
      if (left !== null && Date.now() - left > OLD_AFTER_MS) comeBack()
      left = null
    }
    window.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  })
}
