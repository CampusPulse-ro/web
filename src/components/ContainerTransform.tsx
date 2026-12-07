import { useAnimate } from 'motion/react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from '../design/media'
import { springs } from '../design/motion'
import { takeOrigin } from './origin'

const color = (token: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(token).trim() || 'transparent'

/**
 * M3's container transform: the tapped element's rectangle (a row on the phone, a card on wider
 * screens) grows into the page it opens, its fill settling from `surface-container` to `surface`,
 * while the page's content fades in. Measured against the page's own box, so it works beside the
 * navigation rail too; the page starts at the top (the shell scrolls there on a new path).
 * Without a remembered origin (a reload, a link from elsewhere) or under reduced motion, the page
 * just appears.
 */
export function ContainerTransform({ children }: { children: ReactNode }) {
  const [rect] = useState(takeOrigin)
  const reduced = useReducedMotion()
  const [, animate] = useAnimate()
  const page = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = page.current
    const content = element?.firstElementChild
    if (!rect || reduced || !element || !content) return
    const box = element.getBoundingClientRect()
    // Where the page will be once the shell has scrolled to the top.
    const top = box.top + window.scrollY
    const from = `inset(${rect.top - top}px ${box.right - rect.right}px ${
      top + box.height - rect.bottom
    }px ${rect.left - box.left}px round 20px)`
    const surfaces = [color('--color-surface-container'), color('--color-surface')]
    element.style.clipPath = from
    element.style.backgroundColor = surfaces[0]
    ;(content as HTMLElement).style.opacity = '0'
    const grow = animate(
      element,
      { clipPath: [from, 'inset(0px 0px 0px 0px round 0px)'] },
      springs.spatialDefault,
    )
    const fill = animate(element, { backgroundColor: surfaces }, springs.effectsSlow)
    const show = animate(content, { opacity: [0, 1] }, { ...springs.effectsDefault, delay: 0.07 })
    // Nothing left behind once it has landed (a clip would cut what pops out of the page).
    void Promise.all([grow, fill]).then(() => {
      element.style.clipPath = ''
      element.style.backgroundColor = ''
    })
    return () => {
      grow.stop()
      fill.stop()
      show.stop()
      element.style.clipPath = ''
      element.style.backgroundColor = ''
      ;(content as HTMLElement).style.opacity = ''
    }
  }, [animate, reduced, rect])

  return (
    <div ref={page}>
      <div>{children}</div>
    </div>
  )
}
