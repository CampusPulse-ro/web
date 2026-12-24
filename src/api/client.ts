/**
 * The typed API client. Every call to the CampusPulse API goes through `api`: the paths, request
 * and response shapes come from `schema.d.ts`, generated from the API's contract with
 * `bun run api:types`. Never call `fetch` with a hand-written URL.
 *
 * In a query, wrap the call in `unwrap()`: it returns the data of a 2xx response and throws an
 * `ApiError` for anything else, so TanStack Query sees the failure.
 */
import createClient from 'openapi-fetch'
import { apiBase } from '../config'
import type { components, paths } from './schema'
import { heardServerTime } from './serverTime'

export type Me = components['schemas']['MeResponse']
export type TokenResponse = components['schemas']['TokenResponse']
export type Deadline = components['schemas']['DeadlineResponse']
export type RoomLocation = components['schemas']['RoomLocationResponse']
/** The student's Campus Virtual connection (`/me/campus-virtual`), never its token. */
export type CampusVirtualStatus = components['schemas']['CampusVirtualStatus']

/** Every problem `type` the API sends (an RFC 9110 URL for the framework's own 4xx/5xx). */
export type ProblemType = components['schemas']['ProblemType']
/** The body of every non-2xx answer; some types add fields (the `…Problem` types below). */
export type ProblemDetails = components['schemas']['ProblemDetails']
/** `upt-previously-linked`: the masked email of the account UPT was unlinked from. */
export type EmailHintProblem = components['schemas']['EmailHintProblem']
/** `account-uses-another-email`: the account's email now (masked) and whether UPT is linked. */
export type AccountUsesAnotherEmailProblem = components['schemas']['AccountUsesAnotherEmailProblem']
/** A wrong-code 400 of `/me/email/change/verify`: every wrong code in `wrongCodes`. */
/** `unlink-code-required` (with where the code goes) and `unlink-too-soon` (until when). */
export type UnlinkUptProblem = components['schemas']['UnlinkUptProblem']
export type WrongCodesProblem = components['schemas']['WrongCodesProblem']
export type WrongCode = components['schemas']['WrongCode']

/** Every request gives up after this long instead of hanging the screen. */
const timeoutMs = 8000
/**
 * `/auth/*`, `/me/email/*` and `/me/campus-virtual*` wait longer than the API's own request
 * timeout (30 s), so a client that gives up means the server gave up too. A refresh the server
 * finished while the client had already stopped waiting would leave the client holding a rotated
 * token, and showing that one again later ends the session. The email routes send mail, a few
 * seconds per message (a change sends two): giving up sooner says "can't reach" while the codes
 * are already on their way. Campus Virtual's answer for the API to wait on (up to 20 s a call):
 * giving up sooner says "can't reach" for a connection that was made.
 */
const longTimeoutMs = 35_000
const waitsLong = (path: string) =>
  path.startsWith('/auth/') ||
  path.startsWith('/me/email/') ||
  path === '/me/campus-virtual' ||
  path.startsWith('/me/campus-virtual/')

/**
 * How requests get the signed-in student's access token, set by `auth/session.ts` (which owns the
 * tokens). Kept as hooks so this file doesn't import the session, which imports `api`.
 */
export interface SessionHooks {
  /** A valid access token, refreshed first if it is about to expire; null when signed out. */
  accessToken(): Promise<string | null>
  /** The API refused `rejected` (401): a new token to retry with once, or null (signed out). */
  replaceRejected(rejected: string): Promise<string | null>
  /** Even a fresh token was refused: the session is over. */
  sessionRefused(): void
  /** `404 account-gone` for the student of `token`: the account was deleted, maybe from another device. */
  accountGone(token: string): void
}

let session: SessionHooks | null = null

export function setSessionHooks(hooks: SessionHooks | null) {
  session = hooks
}

const waitingForSignIn = new Set<() => void>()
/** For work that is kept while nobody is signed in: done after the next sign-in, or in a while, should
 * the session be there all the same. */
export const signedInAgain = () =>
  new Promise<void>((resolve) => {
    const go = () => {
      window.clearTimeout(timer)
      waitingForSignIn.delete(go)
      resolve()
    }
    const timer = window.setTimeout(go, 60_000)
    waitingForSignIn.add(go)
  })
/** A student has signed in: that work goes on. */
export function sessionBegan() {
  for (const go of [...waitingForSignIn]) go()
}

/** The request's path on the API (without the base's own path, if it has one). */
function apiPath(request: Request): string {
  const base = new URL(apiBase || window.location.origin).pathname.replace(/\/+$/, '')
  const path = new URL(request.url).pathname
  return base && path.startsWith(base) ? path.slice(base.length) || '/' : path
}

/** `keepalive`: it goes also from a page that is being closed. Said to `fetch` itself: Firefox neither reads
 * it from a request nor keeps it in a copy of one. */
async function send(request: Request, timeout: number, keepalive = false): Promise<Response> {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(timeout)])
  const response = await fetch(new Request(request, { signal }), { keepalive })
  // A read's answer can be the browser's own copy, with the time of then.
  if (request.method !== 'GET') heardServerTime(response.headers.get('Date'))
  return response
}

/** Whether the account behind a valid token is gone (deleted, maybe on another device): only the
 * API's own word for it counts, not any "not found". */
async function accountIsGone(response: Response): Promise<boolean> {
  if (response.status !== 404) return false
  try {
    const body = (await response.clone().json()) as Partial<ProblemDetails> | null
    return body?.type === 'account-gone'
  } catch {
    return false
  }
}

function withBearer(request: Request, token: string): Request {
  const authorized = new Request(request)
  authorized.headers.set('Authorization', `Bearer ${token}`)
  return authorized
}

/**
 * Every request carries the signed-in student's access token. `/auth/*` never does (it is how a
 * session starts or ends), nor a request that sets its own `Authorization`. A 401 is retried once
 * with a refreshed token; if that is refused too, the session is over. `404 account-gone` means
 * the account was deleted.
 */
async function authorizedFetch(request: Request): Promise<Response> {
  const path = apiPath(request)
  const { keepalive } = request
  if (path.startsWith('/auth/')) return send(request, longTimeoutMs, keepalive)
  const timeout = waitsLong(path) ? longTimeoutMs : timeoutMs
  if (!session || request.headers.has('Authorization')) return send(request, timeout, keepalive)

  let token = await session.accessToken()
  if (!token) return send(request, timeout, keepalive)

  // The body can be read only once: keep a copy for the retry.
  const retry = request.clone()
  let response = await send(withBearer(request, token), timeout, keepalive)

  // A 401 always means our session token: the API answers a refused Microsoft token with 422.
  if (response.status === 401) {
    const fresh = await session.replaceRejected(token)
    if (!fresh) return response
    token = fresh
    response = await send(withBearer(retry, fresh), timeout, keepalive)
    if (response.status === 401) session.sessionRefused()
  }

  if (await accountIsGone(response)) session.accountGone(token)
  return response
}

export const api = createClient<paths>({ baseUrl: apiBase, fetch: authorizedFetch })

/** The API answered, but not with a 2xx. `body` is what it sent back (parsed JSON, or text). */
export class ApiError extends Error {
  readonly status: number
  readonly body: unknown
  /** Seconds from the `Retry-After` header (a 429), or null. */
  readonly retryAfterSeconds: number | null
  /** When that wait ends, in ms since the epoch (fixed when the answer came), or null. */
  readonly retryAt: number | null

  constructor(status: number, body: unknown, retryAfterSeconds: number | null = null) {
    super(`The API answered HTTP ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.body = body
    this.retryAfterSeconds = retryAfterSeconds
    this.retryAt = retryAfterSeconds ? Date.now() + retryAfterSeconds * 1000 : null
  }

  /**
   * The problem `type` the API sent (`invalid-code`, …), if any. Typed by the contract; a type a
   * newer API adds comes through as is and matches no case.
   */
  get type(): ProblemType | null {
    const type = (this.body as Partial<ProblemDetails> | null)?.type
    return typeof type === 'string' ? type : null
  }
}

/**
 * The data of a successful call; throws `ApiError` when the response isn't 2xx. Decides on
 * `response.ok`, so a 204 (no content) is a success with `undefined` data.
 */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  const { response } = result
  if (!response.ok) {
    const retryAfter = Number(response.headers.get('Retry-After'))
    throw new ApiError(
      response.status,
      result.error,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    )
  }
  return result.data as T
}

/** How far an upload has got, in bytes. */
export interface UploadProgress {
  loaded: number
  total: number
}

/**
 * A multipart request that reports its upload's progress (fetch can't: XMLHttpRequest, with the
 * same bearer and the same one retry with a refreshed token on 401 as `api`). `signal` stops it;
 * `onSent` runs once every byte is out (the server is working on it). Resolves the 2xx body,
 * else throws an `ApiError`, or a `TypeError` (network) / `AbortError` (stopped).
 */
export async function sendForm<T>(
  method: 'PUT' | 'POST',
  path: string,
  form: FormData,
  {
    onProgress,
    onSent,
    signal,
  }: {
    onProgress?: (progress: UploadProgress) => void
    onSent?: () => void
    signal?: AbortSignal
  } = {},
): Promise<T> {
  const url = `${apiBase}${path}`
  const attempt = (token: string | null) =>
    new Promise<{ status: number; text: string; retryAfter: string | null }>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open(method, url)
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      xhr.setRequestHeader('Accept', 'application/json, application/problem+json')
      xhr.upload.onprogress = (event) =>
        onProgress?.({ loaded: event.loaded, total: event.lengthComputable ? event.total : 0 })
      xhr.upload.onload = () => onSent?.()
      xhr.onload = () =>
        resolve({
          status: xhr.status,
          text: xhr.responseText,
          retryAfter: xhr.getResponseHeader('Retry-After'),
        })
      xhr.onerror = () => reject(new TypeError('The upload could not reach the API'))
      xhr.onabort = () => reject(new DOMException('The upload was stopped', 'AbortError'))
      if (signal?.aborted) {
        reject(new DOMException('The upload was stopped', 'AbortError'))
        return
      }
      signal?.addEventListener('abort', () => xhr.abort(), { once: true })
      xhr.send(form)
    })

  const token = (await session?.accessToken()) ?? null
  let answer = await attempt(token)
  if (answer.status === 401 && token && session) {
    const fresh = await session.replaceRejected(token)
    if (fresh) {
      answer = await attempt(fresh)
      if (answer.status === 401) session.sessionRefused()
    }
  }
  let body: unknown = answer.text
  try {
    body = answer.text ? JSON.parse(answer.text) : null
  } catch {
    // not JSON: keep the text
  }
  if (answer.status >= 200 && answer.status < 300) return body as T
  const retryAfter = answer.retryAfter ? Number(answer.retryAfter) : null
  throw new ApiError(answer.status, body, Number.isFinite(retryAfter) ? retryAfter : null)
}
