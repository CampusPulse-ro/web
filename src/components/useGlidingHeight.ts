import { useLayoutEffect, type RefObject } from 'react'
import { easing } from '../design/motion'

/** Less than this (a line typed into a growing field) is no change of content. */
const SMALL = 32

/**
 * A surface whose content changes (the next step, an error, a longer list) goes to its new height
 * instead of jumping there. Nothing moves when the window itself changes (a phone's keyboard).
 * `scroller`: the part that scrolls when the content doesn't fit; no scrollbar flashes meanwhile.
 */
export function useGlidingHeight(
  surface: RefObject<HTMLElement | null>,
  scroller: RefObject<HTMLElement | null>,
  still: boolean,
) {
  useLayoutEffect(() => {
    const element = surface.current
    if (!element || still) return
    let [height, room] = [element.offsetHeight, window.innerHeight]
    let glide: Animation | null = null
    const observer = new ResizeObserver(() => {
      if (glide) return
      const [from, resized] = [height, room !== window.innerHeight]
      height = element.offsetHeight
      room = window.innerHeight
      if (resized || Math.abs(height - from) < SMALL) return
      const body = scroller.current
      if (body) body.style.overflowY = 'hidden'
      glide = element.animate([{ height: `${from}px` }, { height: `${height}px` }], {
        duration: easing.panelFlight.ms,
        easing: easing.panelFlight.curve,
      })
      glide.onfinish = () => {
        if (body) body.style.overflowY = ''
        glide = null
      }
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      glide?.cancel()
    }
  }, [surface, scroller, still])
}
