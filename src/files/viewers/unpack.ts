import type { Unzipped } from 'fflate'

const MB = 1024 * 1024
/** What all of an office file that is shown may unpack to, and its text (its XML). */
const MOST_ALL = 100 * MB
const MOST_TEXT = 40 * MB
/** The tags in it, which a browser's work on it goes by: a workbook of some 700,000 cells. */
const MOST_TAGS = 3_000_000

const TEXT = /\.(xml|rels)$/i

/** How many tags there are in an XML. */
export function tagsIn(xml: Uint8Array): number {
  let count = 0
  for (let at = xml.indexOf(0x3c); at >= 0; at = xml.indexOf(0x3c, at + 1)) count++
  return count
}

/**
 * The parts of an office file (a zip) that `wanted` names. A small file can unpack to more than a tab
 * holds, or to more than it can read: past the limits it is refused. No part gets longer than the file
 * says it is (`unzipSync` gives each just that room), but one that isn't packed, which is as long as it is.
 */
export async function unpack(
  bytes: Uint8Array,
  wanted: (name: string) => boolean,
  { mostText = MOST_TEXT, mostTags = MOST_TAGS } = {},
): Promise<Unzipped> {
  const { unzipSync } = await import('fflate')
  let text = 0
  let all = 0
  const parts = unzipSync(bytes, {
    filter: ({ name, size, originalSize }) => {
      if (!wanted(name)) return false
      const most = Math.max(size, originalSize)
      all += most
      if (TEXT.test(name)) text += most
      if (text > mostText || all > MOST_ALL) throw new Error('Too big to show')
      return true
    },
  })
  let tags = 0
  for (const [name, part] of Object.entries(parts)) if (TEXT.test(name)) tags += tagsIn(part)
  if (tags > mostTags) throw new Error('Too much to show')
  return parts
}
