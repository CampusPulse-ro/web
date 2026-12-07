import { animate } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useNavigationType } from 'react-router-dom'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'
import { takeLeaving } from './origin'

const color = (token: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(token).trim() || 'transparent'

/**
 * The container transform in reverse, on Back (`courses-ux/01` §1.6): the page just left (it grew
 * out of a card or row with `data-origin-key`) shrinks into that card while the list shows
 * through, its fill settling from `surface` to the card's `surface-container`. Only when coming
 * back (a POP), with the card on screen once the shell is at the top, and never under reduced
 * motion. Call it in the list once its cards are on the page (`ready`).
 */
export function useShrinkBack(ready: boolean) {
  const navigation = useNavigationType()
  const reduced = useReducedMotion()
  const [mountedAt] = useState(() => performance.now())
  // Read in the commit, not while rendering: the page left records itself as it unmounts, which
  // happens after this list has rendered.
  const key = useRef<string | null>(null)
  const done = useRef(false)

  useLayoutEffect(() => {
    key.current ??= takeLeaving() ?? ''
    if (done.current || !ready || !key.current || navigation !== 'POP' || reduced) return
    done.current = true
    // The list must come in time for the motion to read as one.
    if (performance.now() - mountedAt > 800) return
    const card = document.querySelector<HTMLElement>(
      `[data-origin-key="${CSS.escape(key.current)}"]`,
    )
    const main = document.getElementById('main')
    if (!card || !main) return
    const area = main.getBoundingClientRect()
    const left = area.left + (parseFloat(getComputedStyle(main).paddingLeft) || 0)
    const right = area.right
    const height = window.innerHeight
    const rect = card.getBoundingClientRect()
    // Where the card will be once the shell has scrolled to the top.
    const top = rect.top + window.scrollY
    const bottom = top + rect.height
    if (bottom > height || top < 0) return
    const radius = getComputedStyle(card).borderTopLeftRadius || '20px'

    const veil = document.createElement('div')
    veil.setAttribute('aria-hidden', 'true')
    Object.assign(veil.style, {
      position: 'fixed',
      left: `${left}px`,
      top: '0px',
      width: `${right - left}px`,
      height: `${height}px`,
      zIndex: '20',
      pointerEvents: 'none',
      backgroundColor: color('--color-surface'),
    })
    document.body.append(veil)
    const to = `inset(${top}px ${right - rect.right}px ${height - bottom}px ${rect.left - left}px round ${radius})`
    const shrink = animate(
      veil,
      { clipPath: ['inset(0px 0px 0px 0px round 0px)', to] },
      springs.spatialDefault,
    )
    const fill = animate(
      veil,
      { backgroundColor: [color('--color-surface'), color('--color-surface-container')] },
      springs.effectsDefault,
    )
    void shrink.then(() =>
      animate(veil, { opacity: [1, 0] }, springs.effectsFast).then(() => veil.remove()),
    )
    return () => {
      // React's development double-run, or the list leaving at once: start clean.
      done.current = false
      shrink.stop()
      fill.stop()
      veil.remove()
    }
  }, [ready, navigation, reduced, mountedAt])
}
