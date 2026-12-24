import type { Unzipped } from 'fflate'

/** What an office file's text (its XML), and all of it that is shown, may unpack to. */
const MOST_TEXT = 40 * 1024 * 1024
const MOST_ALL = 100 * 1024 * 1024

/**
 * The parts of an office file (a zip) that `wanted` names. A small file can unpack to more than a tab
 * holds: past the limits it is refused before anything is unpacked, and no part gets longer than the file
 * says it is (`unzipSync` gives each just that room).
 */
export async function unpack(
  bytes: Uint8Array,
  wanted: (name: string) => boolean,
  mostText = MOST_TEXT,
): Promise<Unzipped> {
  const { unzipSync } = await import('fflate')
  let text = 0
  let all = 0
  return unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (!wanted(name)) return false
      all += originalSize
      if (/\.(xml|rels)$/i.test(name)) text += originalSize
      if (text > mostText || all > MOST_ALL) throw new Error('Too big to show')
      return true
    },
  })
}
