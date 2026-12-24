import { strFromU8, zipSync } from 'fflate'
import { unpack } from './unpack'

/**
 * A document past which a browser takes too long to lay it out: Firefox and Safari draw in the same thread
 * as our page, which waits meanwhile. A report of 200 pages has a tenth of the first two.
 */
const MOST_TEXT = 12 * 1024 * 1024
const MOST_TAGS = 400_000
/** In one paragraph: the work on a line grows with its square. */
const MOST_IN_PARAGRAPH = 10_000
/** Tables within tables: every step multiplies the work. */
const DEEPEST = 6

const TEXT = /\.(xml|rels)$/i
const DRAWN = /\.(xml|rels|png|jpe?g|gif|bmp|webp|svg|tiff?|odttf|ttf|otf)$/i

const PARAGRAPH_ENDS = /<\/(?:[\w.-]+:)?p>|<(?:[\w.-]+:)?p(?:\s[^>]*)?\/>/g

/** What there is to lay out in an XML: its tags, the most of them in one paragraph, and how many tables
 * deep it goes. */
export function sizeOf(xml: string) {
  const tags = (text: string) => text.split('<').length - 1
  let longest = 0
  let from = 0
  for (const end of xml.matchAll(PARAGRAPH_ENDS)) {
    longest = Math.max(longest, tags(xml.slice(from, end.index)))
    from = end.index + end[0].length
  }
  let depth = 0
  let deepest = 0
  for (const [tag, end] of xml.matchAll(/<(\/?)(?:[\w.-]+:)?tbl(?:\s[^>]*)?>/g))
    if (end) depth--
    else if (!tag.endsWith('/>')) deepest = Math.max(deepest, ++depth)
  return { tags: tags(xml), longest, deepest }
}

/**
 * The parts of a Word document that are drawn (its text, styles, pictures, fonts), packed again without
 * the rest. One that is more than a browser can lay out is refused here, before anything is drawn.
 */
export async function drawnParts(bytes: Uint8Array): Promise<Uint8Array> {
  const parts = await unpack(bytes, (name) => DRAWN.test(name), MOST_TEXT)
  let all = 0
  for (const [name, part] of Object.entries(parts)) {
    if (!TEXT.test(name)) continue
    const { tags, longest, deepest } = sizeOf(strFromU8(part))
    all += tags
    if (all > MOST_TAGS || longest > MOST_IN_PARAGRAPH || deepest > DEEPEST)
      throw new Error('Too much to draw')
  }
  return zipSync(parts, { level: 0 })
}
