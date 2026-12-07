/**
 * The `motion` library's animation features (layout, drag, gestures), loaded after the first
 * render so they stay out of the initial bundle (`LazyMotion` in App.tsx). Until they arrive,
 * `m` components render in place without animating.
 */
import { domMax } from 'motion/react'

export default domMax
