import { jpegOrientation } from './exif'
import { baseName, kindOfFile } from './files'
import { missingIn, wrap } from './textLayout'

/**
 * Conversions done in the browser (spec 05 §5.5), loaded only when one runs: text or code to PDF
 * (Roboto and Roboto Mono embedded, so Romanian diacritics come out right), images to PDF (one A4
 * page each, turned to fit), several PDFs into one, several files into one .zip. The student's
 * files never leave the device for these.
 */
export type Conversion = 'textToPdf' | 'imagesToPdf' | 'pdfsToPdf' | 'zip'

/** A4 in PDF points, portrait. */
const A4: [number, number] = [595.28, 841.89]
const MARGIN = 48

async function fontBytes(mono: boolean): Promise<ArrayBuffer> {
  const url = mono
    ? (await import('@expo-google-fonts/roboto-mono/400Regular/RobotoMono_400Regular.ttf?url'))
        .default
    : (await import('@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf?url')).default
  return (await fetch(url)).arrayBuffer()
}

/** The PDF would lose these: the student decides whether it may. */
export class SymbolsMissingError extends Error {
  readonly symbols: string[]
  constructor(symbols: string[]) {
    super(`The font has no ${symbols.join(' ')}`)
    this.name = 'SymbolsMissingError'
    this.symbols = symbols
  }
}

/** Text or code as a PDF: code in mono, prose wrapped at words; pages as it needs. Throws
 * `SymbolsMissingError` for characters the font can't draw, unless it may go `without` them. */
async function textToPdf(file: File, without: boolean): Promise<Uint8Array> {
  const [{ PDFDocument, rgb }, { default: fontkit }, { decodeText }] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
    import('../../files/viewers/text'),
  ])
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const mono = !['txt', 'md', 'markdown', 'log'].includes(ext)
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(await fontBytes(mono), { subset: true })
  const size = mono ? 9.5 : 11
  const leading = size * 1.45
  const glyphs = new Set(font.getCharacterSet())
  const draws = (code: number) => glyphs.has(code)
  const text = (await decodeText(file, null)).text.replace(/\r\n?/g, '\n')
  const missing = missingIn(text, draws)
  if (missing.length > 0 && !without) throw new SymbolsMissingError(missing)
  const drawable = (line: string) =>
    [...line.replace(/\t/g, '    ')]
      .filter((char) => char === ' ' || draws(char.codePointAt(0) ?? 0))
      .join('')
  const lines = text.split('\n').flatMap((line) =>
    wrap(drawable(line), {
      width: A4[0] - 2 * MARGIN,
      widthOf: (part) => font.widthOfTextAtSize(part, size),
      code: mono,
    }),
  )
  let page = doc.addPage(A4)
  let y = A4[1] - MARGIN - size
  for (const line of lines) {
    if (y < MARGIN) {
      page = doc.addPage(A4)
      y = A4[1] - MARGIN - size
    }
    if (line) page.drawText(line, { x: MARGIN, y, size, font, color: rgb(0.1, 0.1, 0.12) })
    y -= leading
  }
  return doc.save()
}

/** An image the PDF can embed: JPEG and PNG as they are, anything else redrawn as JPEG; a photo the
 * phone was turned for too, or it would lie on its side. */
async function embeddable(file: File): Promise<{ bytes: ArrayBuffer; png: boolean }> {
  const type =
    file.type || (kindOfFile(file.name) === 'image' ? `image/${file.name.split('.').pop()}` : '')
  if (/jpe?g$/i.test(type)) {
    const bytes = await file.arrayBuffer()
    if (jpegOrientation(bytes) === 1) return { bytes, png: false }
  }
  if (/png$/i.test(type)) return { bytes: await file.arrayBuffer(), png: true }
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  // A transparent GIF or WebP on white, as it would print.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.9),
  )
  if (!blob) throw new Error('Could not redraw the image')
  return { bytes: await blob.arrayBuffer(), png: false }
}

/** One A4 page per image, landscape for a wide one, the image fitted inside the margins. */
async function imagesToPdf(files: File[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  for (const file of files) {
    const { bytes, png } = await embeddable(file)
    const image = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
    const wide = image.width > image.height
    const [w, h] = wide ? [A4[1], A4[0]] : A4
    const margin = 24
    const scale = Math.min((w - 2 * margin) / image.width, (h - 2 * margin) / image.height, 1)
    const page = doc.addPage([w, h])
    const iw = image.width * scale
    const ih = image.height * scale
    page.drawImage(image, { x: (w - iw) / 2, y: (h - ih) / 2, width: iw, height: ih })
  }
  return doc.save()
}

async function pdfsToPdf(files: File[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  for (const file of files) {
    const source = await PDFDocument.load(await file.arrayBuffer())
    const pages = await doc.copyPages(source, source.getPageIndices())
    for (const page of pages) doc.addPage(page)
  }
  return doc.save()
}

async function zip(files: File[]): Promise<Uint8Array> {
  const { zipSync } = await import('fflate')
  const entries: Record<string, Uint8Array> = {}
  for (const file of files) {
    // Two files of the same name inside one zip: the second becomes `name (2).ext`.
    let name = file.name
    for (let n = 2; entries[name]; n++) {
      const dot = file.name.lastIndexOf('.')
      name =
        dot > 0 ? `${file.name.slice(0, dot)} (${n})${file.name.slice(dot)}` : `${file.name} (${n})`
    }
    entries[name] = new Uint8Array(await file.arrayBuffer())
  }
  return zipSync(entries, { level: 6 })
}

/** A name a file system takes (the assignment's own name can hold slashes, colons…). */
export function safeName(name: string): string {
  return (
    name
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || 'files'
  )
}

/**
 * Runs a conversion; `zipName` names the archive (default: the assignment's name + " files").
 * Throws when a file can't be read (an encrypted PDF, an image the browser can't decode), and
 * `SymbolsMissingError` when the PDF would lose characters.
 */
export async function convert(
  kind: Conversion,
  files: File[],
  zipName: string,
  { withoutSymbols = false } = {},
): Promise<File> {
  const now = Date.now()
  const asPdf = (bytes: Uint8Array, name: string) =>
    new File([bytes as BlobPart], `${safeName(baseName(name))}.pdf`, {
      type: 'application/pdf',
      lastModified: now,
    })
  switch (kind) {
    case 'textToPdf':
      return asPdf(await textToPdf(files[0], withoutSymbols), files[0].name)
    case 'imagesToPdf':
      return asPdf(await imagesToPdf(files), files[0].name)
    case 'pdfsToPdf':
      return asPdf(await pdfsToPdf(files), files[0].name)
    case 'zip':
      return new File([(await zip(files)) as BlobPart], `${safeName(zipName)}.zip`, {
        type: 'application/zip',
        lastModified: now,
      })
  }
}
