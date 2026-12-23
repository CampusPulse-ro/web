/** Laying text out for a PDF (`convert.ts`), apart from the PDF itself. */

/** Characters that show nothing: leaving them out changes nothing the reader sees. */
const INVISIBLE = /[\p{Cc}\p{Cf}\u{FE00}-\u{FE0F}]/u

/** A text with only the spaces and line ends every font has: a thin or an em space the font lacks
 * would be left out and join two words. A tab is four spaces. */
export const plainSpaces = (text: string) =>
  text
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[^\S\n\ufeff]/g, ' ')

/** The characters a font can't draw, once each, in the order they come. */
export function missingIn(text: string, draws: (code: number) => boolean): string[] {
  const missing = new Set<string>()
  for (const char of text)
    if (!INVISIBLE.test(char) && !/\s/.test(char) && !draws(char.codePointAt(0) ?? 0))
      missing.add(char)
  return [...missing]
}

/** `word` in pieces that fit: a link or a very long word would run off the page. */
function broken(word: string, width: number, widthOf: (text: string) => number): string[] {
  const chars = [...word]
  const pieces: string[] = []
  while (chars.length > 0) {
    let take = chars.length
    const fits = () => widthOf(chars.slice(0, take).join('')) <= width
    // From a good guess, then one by one.
    if (!fits()) take = Math.ceil((take * width) / widthOf(chars.join('')))
    while (take > 1 && !fits()) take--
    pieces.push(chars.splice(0, Math.max(1, take)).join(''))
  }
  return pieces
}

/** A line of text as the lines it takes on the page: code cut where the page ends, prose at words. */
export function wrap(
  line: string,
  { width, widthOf, code }: { width: number; widthOf: (text: string) => number; code: boolean },
): string[] {
  if (widthOf(line) <= width) return [line]
  if (code) return broken(line, width, widthOf)
  const out: string[] = []
  let current = ''
  for (const word of line.split(/(\s+)/)) {
    if (widthOf((current + word).trimEnd()) <= width) {
      current += word
      continue
    }
    if (current.trim()) out.push(current.trimEnd())
    const pieces = broken(word.trimStart(), width, widthOf)
    current = pieces.pop() ?? ''
    out.push(...pieces)
  }
  out.push(current)
  return out
}
