import { m } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { springs } from '../design/motion'

/** Icon-only buttons: every IconButton, ⋮ menu, the bell and the rest share the class. */
const SELECTOR = '.cp-icon-btn'
const HOVER_DELAY = 500

interface Tip {
  text: string
  anchor: DOMRect
}

/**
 * An icon button's name as an M3 plain tooltip (#181), for the whole app: after half a second
 * of hover, or at once on keyboard focus; gone on leave, blur, a press, a scroll or Esc. Below
 * the button, above when there's no room, always inside the window. Hidden from screen readers:
 * they read the button's own label. A button with a native `title` keeps that instead.
 */
export function IconTooltips() {
  const [tip, setTip] = useState<Tip | null>(null)
  const bubble = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let timer = 0
    let shownOn: HTMLElement | null = null
    const textOf = (element: HTMLElement) =>
      element.hasAttribute('title') ? '' : (element.getAttribute('aria-label') ?? '').trim()
    const show = (element: HTMLElement) => {
      const text = textOf(element)
      if (!text || !element.isConnected) return
      shownOn = element
      setTip({ text, anchor: element.getBoundingClientRect() })
    }
    const hide = () => {
      window.clearTimeout(timer)
      if (!shownOn) return
      shownOn = null
      setTip(null)
    }
    const buttonOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>(SELECTOR) : null

    const onOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const button = buttonOf(event.target)
      if (!button || button === shownOn) return
      hide()
      window.clearTimeout(timer)
      timer = window.setTimeout(() => show(button), HOVER_DELAY)
    }
    const onOut = (event: PointerEvent) => {
      const button = buttonOf(event.target)
      if (!button) return
      if (event.relatedTarget instanceof Node && button.contains(event.relatedTarget)) return
      window.clearTimeout(timer)
      if (shownOn === button && document.activeElement !== button) hide()
    }
    const onFocusIn = (event: FocusEvent) => {
      const button = buttonOf(event.target)
      if (!button || !button.matches(':focus-visible')) return
      hide()
      show(button)
    }
    const onFocusOut = (event: FocusEvent) => {
      if (buttonOf(event.target) === shownOn) hide()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide()
    }
    const options = { capture: true, passive: true }
    window.addEventListener('pointerover', onOver, options)
    window.addEventListener('pointerout', onOut, options)
    window.addEventListener('focusin', onFocusIn, options)
    window.addEventListener('focusout', onFocusOut, options)
    window.addEventListener('pointerdown', hide, options)
    window.addEventListener('keydown', onKey, options)
    window.addEventListener('scroll', hide, options)
    window.addEventListener('resize', hide, options)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerover', onOver, options)
      window.removeEventListener('pointerout', onOut, options)
      window.removeEventListener('focusin', onFocusIn, options)
      window.removeEventListener('focusout', onFocusOut, options)
      window.removeEventListener('pointerdown', hide, options)
      window.removeEventListener('keydown', onKey, options)
      window.removeEventListener('scroll', hide, options)
      window.removeEventListener('resize', hide, options)
    }
  }, [])

  // Placed once its size is known: below (above if it wouldn't fit), centred, inside the window.
  useLayoutEffect(() => {
    const element = bubble.current
    if (!tip || !element) return
    const { width, height } = element.getBoundingClientRect()
    const gap = 4
    const margin = 8
    const below = tip.anchor.bottom + gap
    const top =
      below + height <= window.innerHeight - margin ? below : tip.anchor.top - gap - height
    const left = Math.min(
      Math.max(margin, tip.anchor.left + tip.anchor.width / 2 - width / 2),
      window.innerWidth - width - margin,
    )
    element.style.left = `${Math.round(left)}px`
    element.style.top = `${Math.round(Math.max(margin, top))}px`
    element.style.visibility = 'visible'
  }, [tip])

  if (!tip) return null
  return createPortal(
    <m.div
      key={`${tip.text}${tip.anchor.x},${tip.anchor.y}`}
      ref={bubble}
      aria-hidden="true"
      className="pointer-events-none fixed z-[100] max-w-60 rounded-[4px] bg-inverse-surface px-2 py-1 text-body-s text-inverse-on-surface"
      style={{ left: 0, top: 0, visibility: 'hidden' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={springs.effectsFast}
    >
      {tip.text}
    </m.div>,
    document.body,
  )
}
