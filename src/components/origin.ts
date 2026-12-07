/** The rectangle a container transform starts from, remembered on the tap that opens it. */
let origin: { rect: DOMRect; at: number } | null = null

/** Call on the tap (or click) that opens a detail screen: it will grow out of this element. */
export function rememberOrigin(element: Element) {
  origin = { rect: element.getBoundingClientRect(), at: performance.now() }
}

/** The remembered rect if the tap was just now (not cleared on read: StrictMode renders twice). */
export function takeOrigin(): DOMRect | null {
  return origin && performance.now() - origin.at < 700 ? origin.rect : null
}
