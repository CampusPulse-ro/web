import { extensionOf } from '../../activities/assign/files'

export type Shown = 'image' | 'video' | 'audio'

/** Every type that a picture, a sound or a film of a page of ours may have. None opens as a page, but
 * SVG, which gets no address of ours (`useShownUrl`). */
const TYPES: Record<Shown, Record<string, string>> = {
  image: {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    avif: 'image/avif',
    svg: 'image/svg+xml',
  },
  video: { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm' },
  audio: {
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    flac: 'audio/flac',
  },
}

/**
 * The bytes under a type from our own list, by the file's extension. The type a file arrives with is its
 * server's word, and an address of ours opened by itself (the browser's "Open image in new tab") is taken
 * by that type: named a web page, it would be a page of this site. The elements look at the bytes.
 */
export function shownAs(blob: Blob, kind: Shown, name: string): Blob {
  const types = TYPES[kind]
  const said = blob.type.split(';')[0].trim().toLowerCase()
  const type =
    types[extensionOf(name).slice(1)] ??
    Object.values(types).find((known) => known === said) ??
    Object.values(types)[0]
  return blob.type === type ? blob : new Blob([blob], { type })
}
