/**
 * pdf.js and its viewer components, loaded once per page and kept: so a PDF saved on the device
 * still opens when the connection drops. The worker runs from its script held in memory (a blob
 * URL), not fetched on its own.
 */
let loading: ReturnType<typeof load> | null = null

async function load() {
  const pdfjs = await import('pdfjs-dist')
  // The worker's own script, as text in a chunk of ours: no separate request to fail offline.
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?raw')
  pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(
    new Blob([worker.default], { type: 'text/javascript' }),
  )
  // The viewer components find the library on the global object.
  ;(globalThis as { pdfjsLib?: unknown }).pdfjsLib = pdfjs
  const viewer = await import('pdfjs-dist/web/pdf_viewer.mjs')
  await import('pdfjs-dist/web/pdf_viewer.css')
  return { pdfjs, viewer }
}

export function loadPdfJs() {
  loading ??= load().catch((error: unknown) => {
    // Offline before it ever loaded: try again next time.
    loading = null
    throw error
  })
  return loading
}
