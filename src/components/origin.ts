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

/** The page just left, by the key its card or row carries (`data-origin-key`), for Back. */
let leaving: { key: string; at: number } | null = null

/** Call when a page that grew out of a card closes: Back can shrink it into that card again. */
export function rememberLeaving(key: string) {
  leaving = { key, at: performance.now() }
}

/** The page left just now, if any (not cleared on read: StrictMode renders twice). */
export function takeLeaving(): string | null {
  return leaving && performance.now() - leaving.at < 700 ? leaving.key : null
}
