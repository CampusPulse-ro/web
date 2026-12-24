import { strFromU8, zipSync } from 'fflate'
import { unpack } from './unpack'

/**
 * A document past which a browser takes too long to lay it out: Firefox and Safari draw in the same thread
 * as our page, which waits meanwhile. A report of 200 pages should have a tenth of either.
 */
const MOST = { mostText: 12 * 1024 * 1024, mostTags: 400_000 }
/** Tags in one paragraph: the work on a line grows with its square. */
const MOST_IN_PARAGRAPH = 10_000
/** Tables within tables: every step multiplies the work. */
const DEEPEST = 6

const TEXT = /\.(xml|rels)$/i
const DRAWN = /\.(xml|rels|png|jpe?g|gif|bmp|webp|svg|tiff?|odttf|ttf|otf)$/i

// A tag that never ends stops at the next one (`[^<>]`): read on to the end of the text, many of them
// would take the square of its length.
const PARAGRAPH_ENDS = /<\/(?:[\w.-]+:)?p\s*>|<(?:[\w.-]+:)?p(?:\s[^<>]*)?\/>/g
const TABLES = /<(\/?)(?:[\w.-]+:)?tbl(?:\s[^<>]*)?>/g

/** What is hard to lay out in an XML: the most tags in one paragraph, and how many tables deep it goes. */
export function heaviest(xml: string) {
  let longest = 0
  let from = 0
  for (const end of xml.matchAll(PARAGRAPH_ENDS)) {
    longest = Math.max(longest, xml.slice(from, end.index).split('<').length - 1)
    from = end.index + end[0].length
  }
  let depth = 0
  let deepest = 0
  for (const [tag, end] of xml.matchAll(TABLES))
    if (end) depth--
    else if (!tag.endsWith('/>')) deepest = Math.max(deepest, ++depth)
  return { longest, deepest }
}

/**
 * The parts of a Word document that are drawn (its text, styles, pictures, fonts), packed again without
 * the rest. One that is more than a browser can lay out is refused here, before anything is drawn.
 */
export async function drawnParts(bytes: Uint8Array): Promise<Uint8Array> {
  const parts = await unpack(bytes, (name) => DRAWN.test(name), MOST)
  for (const [name, part] of Object.entries(parts)) {
    if (!TEXT.test(name)) continue
    const { longest, deepest } = heaviest(strFromU8(part))
    if (longest > MOST_IN_PARAGRAPH || deepest > DEEPEST) throw new Error('Too much to draw')
  }
  return zipSync(parts, { level: 0 })
}
