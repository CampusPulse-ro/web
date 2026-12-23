import { useEffect, useRef } from 'react'

/** A double click's second half falls on what the first one brought up. */
const DELAY_MS = 500

/**
 * For the button of a last confirmation, which stands where "Continue" stood: runs `action` only once
 * the step has been on screen for half a second, so that a double click can't confirm it unread.
 */
export function useFinalStep(shown: boolean, action: () => void) {
  const since = useRef(Infinity)
  useEffect(() => {
    since.current = shown ? performance.now() : Infinity
  }, [shown])
  return () => {
    if (performance.now() - since.current >= DELAY_MS) action()
  }
}
