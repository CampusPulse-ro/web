import { ApiError, api, sendForm, unwrap } from '../api/client'
import type { components } from '../api/schema'
import { apiBase } from '../config'

type Schemas = components['schemas']
export type ConversionStatus = Schemas['DocumentConversionStatus']

/** Where a conversion ended when it didn't give a PDF, and why (the problem's `reason`). */
export interface ConversionEnd {
  state: 'failed' | 'unsupported' | 'unavailable' | 'limit'
  reason: string | null
}

/** What a read of a conversion gave: the PDF, still waiting (and when to ask again), or nothing yet. */
export type ConversionRead =
  | { kind: 'pdf'; blob: Blob; etag: string | null }
  | { kind: 'waiting'; status: ConversionStatus; retryMs: number }
  | { kind: 'missing' }

/** The converter's answers that end a wait (`conversion-*` problems, api #98). */
export function conversionEndOf(error: unknown): ConversionEnd | null {
  if (error instanceof ConversionEndError) return error.end
  if (!(error instanceof ApiError)) return null
  const reason = (error.body as { reason?: string } | null)?.reason ?? null
  switch (error.type) {
    case 'conversion-unsupported':
      return { state: 'unsupported', reason }
    case 'conversion-failed':
      return { state: 'failed', reason }
    case 'conversion-unavailable':
      return { state: 'unavailable', reason }
    case 'conversion-limit':
      return { state: 'limit', reason }
    default:
      return null
  }
}

/** A status that is itself an end (the converter can answer one as a status too). */
export function endOfStatus(status: ConversionStatus): ConversionEnd | null {
  return status.state === 'failed' ||
    status.state === 'unsupported' ||
    status.state === 'unavailable'
    ? { state: status.state, reason: null }
    : null
}

const retryMsOf = (response: Response) => {
  const seconds = Number(response.headers.get('Retry-After'))
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 10) * 1000 : 2000
}

/** A 200 is the PDF; a 202 is a status as JSON; 404 means it isn't asked for (or expired). */
async function readConversion(result: {
  data?: Blob
  error?: unknown
  response: Response
}): Promise<ConversionRead> {
  const { response } = result
  if (response.status === 404) return { kind: 'missing' }
  const blob = unwrap(result)
  if (response.status === 202)
    return {
      kind: 'waiting',
      status: JSON.parse(await blob.text()) as ConversionStatus,
      retryMs: retryMsOf(response),
    }
  return {
    kind: 'pdf',
    blob: blob.type ? blob : new Blob([blob], { type: 'application/pdf' }),
    etag: response.headers.get('ETag'),
  }
}

/**
 * Asks for a course file's PDF preview (`POST …/files/{fileId}/preview`): ready at once when it
 * was converted before (for anyone), else queued. Problems end it (`conversionEndOf`).
 */
export async function requestPreview(fileId: string): Promise<ConversionStatus> {
  return unwrap(
    await api.POST('/me/campus-virtual/files/{fileId}/preview', { params: { path: { fileId } } }),
  )
}

/** The preview so far: the PDF, a status to wait on, or not asked for (POST again). */
export async function readPreview(fileId: string, signal?: AbortSignal): Promise<ConversionRead> {
  return readConversion(
    await api.GET('/me/campus-virtual/files/{fileId}/preview', {
      params: { path: { fileId } },
      parseAs: 'blob',
      signal,
    }),
  )
}

/** A link to a ready preview that works without our token for a few minutes (pdf.js reads ranges). */
export async function previewLink(fileId: string): Promise<string> {
  const link = unwrap(
    await api.POST('/me/campus-virtual/files/{fileId}/preview/link', {
      params: { path: { fileId } },
    }),
  )
  const base = apiBase || window.location.origin
  return new URL(link.url, base.endsWith('/') ? base : `${base}/`).toString()
}

/**
 * Sends one of the student's own files to the converter (`POST /me/campus-virtual/conversions`,
 * before handing it in): for this student alone, kept 24 hours.
 */
export async function startConversion(file: File, signal?: AbortSignal) {
  const form = new FormData()
  form.append('target', 'pdf')
  form.append('file', file, file.name)
  return sendForm<ConversionStatus>('POST', '/me/campus-virtual/conversions', form, { signal })
}

/** The student's conversion so far: the PDF, a status to wait on, or gone (expired). */
export async function readConversionResult(id: string, signal?: AbortSignal) {
  return readConversion(
    await api.GET('/me/campus-virtual/conversions/{id}', {
      params: { path: { id } },
      parseAs: 'blob',
      signal,
    }),
  )
}

/** Waits `ms`, or less if the wait is stopped. */
export function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })
}

/**
 * Converts one of the student's own files to PDF on CampusPulse's converter and waits for it
 * (`courses-ux/05` §5.5): `onStatus` hears where it is (queued with its place, converting). The PDF
 * comes back named after the file. Problems end it (`conversionEndOf`).
 */
export async function convertOnServer(
  file: File,
  onStatus: (status: ConversionStatus) => void,
  signal?: AbortSignal,
): Promise<File> {
  let status = await startConversion(file, signal)
  let retryMs = 2000
  for (;;) {
    const end = endOfStatus(status)
    if (end) throw new ConversionEndError(end)
    onStatus(status)
    if (status.state !== 'ready') await pause(retryMs, signal)
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError')
    if (!status.id) throw new Error('The converter gave no id')
    const read = await readConversionResult(status.id, signal)
    if (read.kind === 'pdf') {
      const at = file.name.lastIndexOf('.')
      return new File([read.blob], `${at > 0 ? file.name.slice(0, at) : file.name}.pdf`, {
        type: 'application/pdf',
        lastModified: Date.now(),
      })
    }
    if (read.kind === 'missing') {
      // Expired or lost (the server restarted): send it again.
      status = await startConversion(file, signal)
      retryMs = 2000
      continue
    }
    status = read.status
    retryMs = read.retryMs
  }
}

/** A status the converter answered as an end (not a problem response). */
export class ConversionEndError extends Error {
  readonly end: ConversionEnd
  constructor(end: ConversionEnd) {
    super(`The conversion ended: ${end.state}`)
    this.end = end
  }
}
