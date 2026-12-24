/**
 * Every address that comes from data: a course's link, a link in a teacher's text, in a document or in a
 * message, Campus Virtual's own pages. Somebody typed it, so it may be anything. What gets to a link or
 * a new tab goes through here, and only web and mail addresses do; `addresses.test.ts` keeps it so.
 */

function parsed(value: string | null | undefined, protocols: string[]): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value)
    return protocols.includes(url.protocol) ? url.href : undefined
  } catch {
    return undefined
  }
}

/** A web address, for a link's `href`; undefined (not a link) for anything else. */
export const webAddress = (value: string | null | undefined) => parsed(value, ['https:', 'http:'])

/** The same, or a mail address (`mailto:`). */
export const outsideAddress = (value: string | null | undefined) =>
  parsed(value, ['https:', 'http:', 'mailto:'])

/** Opens a web or mail address in a tab of its own, which knows nothing of this one. */
export function openOutside(value: string | null | undefined) {
  const address = outsideAddress(value)
  if (address) window.open(address, '_blank', 'noopener,noreferrer')
}

/** Opens a file that the page holds (an object URL of ours) in a tab of its own. */
export function openOwnFile(objectUrl: string) {
  if (objectUrl.startsWith('blob:')) window.open(objectUrl, '_blank', 'noopener')
}

const VIDEO_HOSTS = ['www.youtube-nocookie.com', 'www.youtube.com']

/** A video to play in its place: YouTube's own player, and no other page. */
export function videoAddress(value: string | null | undefined): string | undefined {
  const address = parsed(value, ['https:'])
  if (!address) return undefined
  const { host, pathname } = new URL(address)
  return VIDEO_HOSTS.includes(host) && pathname.startsWith('/embed/') ? address : undefined
}
