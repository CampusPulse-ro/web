/** Browsers take 64 KB of `keepalive` bodies at a time, all requests of the page together, and refuse one
 * that is too much. A little less, for what else says it. */
const ROOM = 60 * 1024
let taken = 0

/**
 * Sends `body` so that it arrives also when the page is closed meanwhile (`keepalive`), while there is room;
 * more than that goes as any request, only from a page that stays.
 */
export async function fromClosedPage<T>(
  body: unknown,
  send: (keepalive: boolean) => Promise<T>,
): Promise<T> {
  const size = new TextEncoder().encode(JSON.stringify(body)).length
  if (taken + size > ROOM) return send(false)
  taken += size
  try {
    return await send(true)
  } finally {
    taken -= size
  }
}
