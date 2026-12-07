import { baseName, kindOfFile } from './files'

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

/** Text without what a PDF font can't draw: control characters (tabs become four spaces). */
function printable(line: string): string {
  // eslint-disable-next-line no-control-regex -- removing control characters is the point
  return line.replace(/\t/g, '    ').replace(/[\u0000-\u001f\u007f]/g, '')
}

/** Text or code as a PDF: code in mono, prose wrapped at words; pages as it needs. */
async function textToPdf(file: File): Promise<Uint8Array> {
  const [{ PDFDocument, rgb }, { default: fontkit }] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
  ])
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const mono = !['txt', 'md', 'markdown', 'log'].includes(ext)
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(await fontBytes(mono), { subset: true })
  const size = mono ? 9.5 : 11
  const leading = size * 1.45
  const width = A4[0] - 2 * MARGIN
  // Missing glyphs (emoji, scripts the font lacks) are dropped rather than failing the whole file.
  const glyphs = new Set(font.getCharacterSet())
  const safe = (text: string) =>
    [...text].filter((char) => char === ' ' || glyphs.has(char.codePointAt(0) ?? 0)).join('')
  const wrap = (line: string): string[] => {
    const out: string[] = []
    if (mono) {
      let rest = line
      while (font.widthOfTextAtSize(rest, size) > width) {
        let cut = Math.max(
          1,
          Math.floor((rest.length * width) / font.widthOfTextAtSize(rest, size)),
        )
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--
        out.push(rest.slice(0, cut))
        rest = rest.slice(cut)
      }
      out.push(rest)
      return out
    }
    let current = ''
    for (const word of line.split(/(\s+)/)) {
      const next = current + word
      if (current && font.widthOfTextAtSize(next.trimEnd(), size) > width) {
        out.push(current.trimEnd())
        current = word.trimStart()
      } else current = next
    }
    out.push(current)
    return out
  }

  const text = await file.text()
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line) => wrap(safe(printable(line))))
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

/** An image the PDF can embed: JPEG and PNG as they are, anything else redrawn as JPEG. */
async function embeddable(file: File): Promise<{ bytes: ArrayBuffer; png: boolean }> {
  const type =
    file.type || (kindOfFile(file.name) === 'image' ? `image/${file.name.split('.').pop()}` : '')
  if (/jpe?g$/i.test(type)) return { bytes: await file.arrayBuffer(), png: false }
  if (/png$/i.test(type)) return { bytes: await file.arrayBuffer(), png: true }
  const bitmap = await createImageBitmap(file)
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
 * Throws when a file can't be read (an encrypted PDF, an image the browser can't decode).
 */
export async function convert(kind: Conversion, files: File[], zipName: string): Promise<File> {
  const now = Date.now()
  const asPdf = (bytes: Uint8Array, name: string) =>
    new File([bytes as BlobPart], `${safeName(baseName(name))}.pdf`, {
      type: 'application/pdf',
      lastModified: now,
    })
  switch (kind) {
    case 'textToPdf':
      return asPdf(await textToPdf(files[0]), files[0].name)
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
