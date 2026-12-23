import { useEffect, useRef } from 'react'
import { announce } from './announce'
import { focusArrival } from './arrival'

/** The page's title, which takes the focus when it has to be read out. */
function pageTitle() {
  const title = document.querySelector<HTMLElement>('#main h1')
  if (title && !title.hasAttribute('tabindex')) title.tabIndex = -1
  return title
}

/**
 * For a page that shows something else in place (another week, another day): says `words` to a screen
 * reader when `key` changes. What was pressed may be gone with what it stood in ("Go to that week"):
 * then the focus goes to the page's title, which is read out instead.
 */
export function useSaid(key: string, words: string) {
  const latest = useRef(words)
  useEffect(() => {
    latest.current = words
  })
  const before = useRef(key)
  useEffect(() => {
    if (before.current === key) return
    before.current = key
    focusArrival(pageTitle, () => announce(latest.current))
  }, [key])
}

/** Says a count when typing pauses, once it is near its limit or over it: at every word it would talk
 * over what the student writes. */
export function useSaidNearLimit(count: number, limit: number | null, words: string) {
  const before = useRef(count)
  useEffect(() => {
    if (before.current === count) return
    before.current = count
    if (limit === null || count < limit * 0.9) return
    const timer = window.setTimeout(() => announce(words), 1500)
    return () => window.clearTimeout(timer)
  }, [count, limit, words])
}
