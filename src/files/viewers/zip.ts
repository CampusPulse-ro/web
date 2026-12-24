/** Reads a file's bytes by ranges: a blob on the device, or Campus Virtual's file by HTTP ranges. */
export interface RangeSource {
  size: number
  read(offset: number, length: number): Promise<Uint8Array>
}

export function blobSource(blob: Blob): RangeSource {
  return {
    size: blob.size,
    read: async (offset, length) =>
      new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer()),
  }
}

/** The file's ranges through its short-lived link (a fresh link when it was refused as expired). */
export async function urlSource(link: (fresh: boolean) => Promise<string>): Promise<RangeSource> {
  const get = async (range: string) => {
    let response = await fetch(await link(false), { headers: { Range: range } })
    if (response.status === 403)
      response = await fetch(await link(true), { headers: { Range: range } })
    if (response.status !== 206 && response.status !== 200)
      throw new Error(`HTTP ${response.status}`)
    return response
  }
  // The tail first: it holds the directory, and Content-Range says the whole size.
  const tail = await get(`bytes=-${TAIL}`)
  const size = Number(/\/(\d+)$/.exec(tail.headers.get('Content-Range') ?? '')?.[1]) || 0
  const tailBytes = new Uint8Array(await tail.arrayBuffer())
  return {
    size: size || tailBytes.length,
    read: async (offset, length) => {
      // Inside the tail already read: no request.
      const tailStart = (size || tailBytes.length) - tailBytes.length
      if (offset >= tailStart)
        return tailBytes.slice(offset - tailStart, offset - tailStart + length)
      const response = await get(`bytes=${offset}-${offset + length - 1}`)
      const bytes = new Uint8Array(await response.arrayBuffer())
      // A server that ignored the range sent it all.
      return response.status === 200 ? bytes.slice(offset, offset + length) : bytes
    },
  }
}

/** The end-of-directory record and the longest comment that may follow it. */
const TAIL = 22 + 0xffff

export interface ZipEntry {
  path: string
  size: number
  compressedSize: number
  method: number
  encrypted: boolean
  directory: boolean
  offset: number
}

export class ZipError extends Error {
  readonly reason: 'notZip' | 'tooBig' | 'unsupported'
  constructor(reason: 'notZip' | 'tooBig' | 'unsupported') {
    super(`zip: ${reason}`)
    this.reason = reason
  }
}

const u16 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8)
const u32 = (bytes: Uint8Array, at: number) => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0

/** A zip's listing, from its central directory alone (a big zip lists without being read whole). */
export async function listZip(source: RangeSource): Promise<ZipEntry[]> {
  const tailLength = Math.min(TAIL, source.size)
  const tail = await source.read(source.size - tailLength, tailLength)
  let end = -1
  for (let i = tail.length - 22; i >= 0; i--)
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) {
      end = i
      break
    }
  if (end < 0) throw new ZipError('notZip')
  const count = u16(tail, end + 10)
  const directorySize = u32(tail, end + 12)
  const directoryOffset = u32(tail, end + 16)
  if (directoryOffset === 0xffffffff || count === 0xffff) throw new ZipError('unsupported')
  if (count > 10_000) throw new ZipError('tooBig')
  const directory = await source.read(directoryOffset, directorySize)
  const utf8 = new TextDecoder('utf-8')
  const entries: ZipEntry[] = []
  let at = 0
  for (let i = 0; i < count && at + 46 <= directory.length; i++) {
    if (u32(directory, at) !== 0x02014b50) break
    const nameLength = u16(directory, at + 28)
    const extraLength = u16(directory, at + 30)
    const commentLength = u16(directory, at + 32)
    const path = utf8.decode(directory.subarray(at + 46, at + 46 + nameLength))
    entries.push({
      path,
      size: u32(directory, at + 24),
      compressedSize: u32(directory, at + 20),
      method: u16(directory, at + 10),
      encrypted: (u16(directory, at + 8) & 1) === 1,
      directory: path.endsWith('/'),
      offset: u32(directory, at + 42),
    })
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** One entry's bytes: read from its local header on, inflated if it was deflated. */
export async function readEntry(source: RangeSource, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.encrypted || (entry.method !== 0 && entry.method !== 8))
    throw new ZipError('unsupported')
  if (Math.max(entry.size, entry.compressedSize) > 200 * 1024 * 1024) throw new ZipError('tooBig')
  // Without a size to keep to, it would be unpacked without a limit.
  if (entry.size === 0) return new Uint8Array()
  const header = await source.read(entry.offset, 30)
  if (u32(header, 0) !== 0x04034b50) throw new ZipError('notZip')
  const start = entry.offset + 30 + u16(header, 26) + u16(header, 28)
  const data = await source.read(start, entry.compressedSize)
  if (entry.method === 0) return data
  const { inflate } = await import('fflate')
  // Off the main thread (fflate's own worker), so a big entry doesn't freeze the page.
  return new Promise((resolve, reject) =>
    inflate(data, { size: entry.size }, (error, out) => (error ? reject(error) : resolve(out))),
  )
}
