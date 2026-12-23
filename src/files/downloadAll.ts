import { fetchFile, isCurrent, readCopy } from './device'
import { saveBlob } from './links'
import type { FileInfo } from './meta'

/** A name a file system takes: no path separators or reserved characters, not empty. */
function safe(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'files'
}

/** A folder's file keeps its subfolders inside the zip ("src/hello.c"); nothing leaves it. */
function entryName(name: string): string {
  const parts = name
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part && part !== '.' && part !== '..')
    .map(safe)
  return parts.join('/') || 'file'
}

/** "notes.pdf", then "notes (2).pdf" for a second file of the same name. */
function unique(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`
    if (!taken.has(candidate)) return candidate
  }
}

/**
 * A folder's **Download all** (`courses-ux/04` §4.5): a zip built in the browser from its files
 * (Campus Virtual's own folder zip is a session page the token can't use), named after the
 * folder. Each file comes from this device's copy when it has this version, else from Campus Virtual; the
 * zip stores them as they are (most are compressed already) and grows as they arrive. Rejects
 * with the file that couldn't be read.
 */
export async function downloadAll(
  files: FileInfo[],
  folder: string,
  { onFile, signal }: { onFile?: (done: number) => void; signal?: AbortSignal } = {},
): Promise<void> {
  const { Zip, ZipPassThrough } = await import('fflate')
  const parts: Uint8Array[] = []
  let failure: unknown = null
  const zip = new Zip((error, chunk) => {
    if (error) failure = error
    else parts.push(chunk)
  })
  const taken = new Set<string>()
  let done = 0
  for (const file of files) {
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
    let blob: Blob
    try {
      const copy = await readCopy(file.fileId)
      blob =
        copy && (isCurrent(copy.entry, file.modifiedAt) || navigator.onLine === false)
          ? copy.blob
          : (await fetchFile(file.fileId, { signal })).blob
    } catch (error) {
      throw Object.assign(new Error(`Not read: ${file.name}`), { file, cause: error })
    }
    const name = unique(entryName(file.name), taken)
    taken.add(name)
    const entry = new ZipPassThrough(name)
    if (file.modifiedAt) entry.mtime = new Date(file.modifiedAt)
    zip.add(entry)
    entry.push(new Uint8Array(await blob.arrayBuffer()), true)
    done += 1
    onFile?.(done)
  }
  zip.end()
  if (failure) throw failure
  saveBlob(new Blob(parts as BlobPart[], { type: 'application/zip' }), `${safe(folder)}.zip`)
}
