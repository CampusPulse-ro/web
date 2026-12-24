/**
 * Draws a Word document inside a frame of its own (`DocxView` makes it, `vite.config.ts` bundles this).
 * The document is someone else's and the drawing is a library's, so the frame has no origin, no storage
 * and nothing it may load: its policy lets this one script in, and the pictures and fonts that are in the
 * document.
 */
import { renderAsync } from 'docx-preview'
import { stepZoom } from '../zoomSteps'
import type { FromFrame, ToFrame } from './docxMessages'
import { drawnParts } from './docxParts'

// The frame has no origin that either could name the other by; nothing said here is a secret.
const say = (message: FromFrame) => window.parent.postMessage(message, '*')

const styles = document.createElement('div')
const pages = document.createElement('div')
pages.className = 'pages'
pages.tabIndex = 0
document.body.append(styles, pages)

/** Null: fitted to the width; else the zoom the student chose. */
let chosen: number | null = null
let shown = 1

function fit() {
  const wrapper = pages.querySelector<HTMLElement>('.docx-wrapper')
  if (!wrapper) return
  wrapper.style.zoom = ''
  // The pages are drawn at their real size (A4: 21 cm); one without a size flows to the width.
  const drawn = [...wrapper.querySelectorAll<HTMLElement>('section.docx')]
  const natural = Math.max(1, ...drawn.map((page) => page.offsetWidth))
  const fitted = drawn.some((page) => page.style.width)
    ? Math.min(3, Math.max(0.25, (pages.clientWidth - 16) / natural))
    : 1
  shown = chosen ?? fitted
  wrapper.style.zoom = String(shown)
}

async function draw(bytes: ArrayBuffer) {
  await renderAsync(await drawnParts(new Uint8Array(bytes)), pages, styles, {
    className: 'docx',
    inWrapper: true,
    ignoreLastRenderedPageBreak: true,
    experimental: false,
    useBase64URL: true,
    // A web page inside the document is no part of its text.
    renderAltChunks: false,
  })
  fit()
}

window.addEventListener('message', (event: MessageEvent<ToFrame>) => {
  if (event.source !== window.parent) return
  if (event.data.type === 'zoom') {
    const { step } = event.data
    chosen = step === 0 ? null : stepZoom(shown, step)
    return fit()
  }
  draw(event.data.bytes).then(
    () => say({ type: 'drawn' }),
    () => say({ type: 'failed' }),
  )
})

new ResizeObserver(fit).observe(pages)
pages.addEventListener('scroll', () => say({ type: 'scrolled' }), { once: true })
document.addEventListener('pointerdown', () => say({ type: 'pressed' }))
document.addEventListener('click', (event) => {
  const link = (event.target as Element).closest('a')
  if (!link) return
  event.preventDefault()
  const address = link.getAttribute('href') ?? ''
  // A place in the document; anything else the app looks at before it opens it.
  if (address.startsWith('#')) document.getElementById(address.slice(1))?.scrollIntoView()
  else say({ type: 'open', address })
})
document.addEventListener('keydown', (event) => {
  const { key, shiftKey } = event
  const ctrlKey = event.ctrlKey || event.metaKey
  if (!['F6', 'Escape'].includes(key) && !(ctrlKey && '+=-_0'.includes(key))) return
  event.preventDefault()
  say({ type: 'key', key, shiftKey, ctrlKey })
})
document.addEventListener(
  'wheel',
  (event) => {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    say({ type: 'wheel', deltaY: event.deltaY, deltaMode: event.deltaMode })
  },
  { passive: false },
)

say({ type: 'here' })
