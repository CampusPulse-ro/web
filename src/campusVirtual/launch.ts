/**
 * The pure part of connecting Campus Virtual on the web: the launch address and the check of
 * Moodle's answer. No storage, no React, so it can be read (and checked) on its own. Mobile does
 * the same with its own URL scheme (`mobile/src/campusVirtual/redirect.ts`).
 *
 * Moodle's mobile launch flow (the official Moodle app uses it too): the tab opens `launch.php`
 * with a random `passport`; once the student is signed in, Moodle redirects to
 * `web+campuspulse://token=<base64>`, which the browser hands to our callback route (the page
 * registered itself for those links: `browser.ts`). The base64 decodes to
 * `siteid:::token[:::privatetoken]`, where `siteid` = md5(site address + passport).
 */
import { campusVirtualSsoIssuer, campusVirtualUrl } from '../config'
import { md5 } from './md5'

/** The URL scheme Moodle hands the token to. Browsers only let a page handle `web+…` schemes. */
export const handlerScheme = 'web+campuspulse'

/** Where the browser opens Moodle's answer (`#u=` + the whole `web+campuspulse://…` link). */
export const callbackPath = '/campus-virtual/callback'

/** Where the worker sends the browser on, keeping the answer (`answerWorker.ts`): never shown, the
 * page goes on as the callback. Outside `/campus-virtual/`, the part of the site the worker has. */
export const keptPath = '/campus-virtual-answer'

/**
 * The passport binds Moodle's answer to this tab's launch: only an answer whose siteid is
 * md5(site address + passport) is used. The site address is public, so the passport's
 * unpredictability is what makes that check mean anything: 128 bits from the browser's secure
 * random generator.
 */
export function newPassport(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Campus Virtual's launch page for this passport: Moodle answers it with the token. */
export function launchUrl(passport: string): string {
  const url = new URL(`${campusVirtualUrl}/admin/tool/mobile/launch.php`)
  url.searchParams.set('service', 'moodle_mobile_app')
  url.searchParams.set('passport', passport)
  url.searchParams.set('urlscheme', handlerScheme)
  // Straight to UPT's Microsoft sign-in instead of Moodle's login page.
  if (campusVirtualSsoIssuer) url.searchParams.set('oauthsso', campusVirtualSsoIssuer)
  return url.toString()
}

/** Campus Virtual's sign-out page (it asks to confirm): for a tab signed in as someone else. */
export function logoutUrl(): string {
  return `${campusVirtualUrl}/login/logout.php`
}

export type RedirectCheck =
  | { ok: true; token: string }
  | {
      ok: false
      /** `not-a-token-link`: not Moodle's answer at all; `malformed`: its payload can't be read;
       * `site-mismatch`: not the answer to the launch with this passport. */
      reason: 'not-a-token-link' | 'malformed' | 'site-mismatch'
    }

const hex32 = /^[0-9a-f]{32}$/

/** Base64, standard or URL-safe, padded or not; null when it isn't. */
function decodeBase64(text: string): string | null {
  const standard = text.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
  if (!/^[A-Za-z0-9+/]*$/.test(standard)) return null
  try {
    return atob(standard.padEnd(standard.length + ((4 - (standard.length % 4)) % 4), '='))
  } catch {
    return null
  }
}

/**
 * Checks Moodle's answer (`web+campuspulse://token=…`, as the browser handed it over) against the
 * launch that used `passport`, and returns the web service token. The private token Moodle may
 * add is dropped here: it turns the token into a browser session, and nothing needs it.
 */
export function checkRedirect(link: string, passport: string): RedirectCheck {
  const match = /^web\+campuspulse:\/\/token=(.+)$/i.exec(link.trim())
  if (!match) return { ok: false, reason: 'not-a-token-link' }
  let payload = match[1].replace(/\/+$/, '')
  if (payload.includes('%')) {
    try {
      payload = decodeURIComponent(payload)
    } catch {
      return { ok: false, reason: 'malformed' }
    }
  }
  // A `+` read back as a space (form encoding) is still a `+`: base64 has no spaces.
  const decoded = decodeBase64(payload.replace(/ /g, '+'))
  if (decoded === null) return { ok: false, reason: 'malformed' }
  const parts = decoded.split(':::')
  if (parts.length < 2 || parts.length > 3) return { ok: false, reason: 'malformed' }
  const [siteId, token] = parts
  // Both are md5 hex strings in Moodle (the token is md5 of a random value).
  if (!hex32.test(siteId) || !hex32.test(token)) return { ok: false, reason: 'malformed' }
  if (siteId !== md5(campusVirtualUrl + passport)) return { ok: false, reason: 'site-mismatch' }
  return { ok: true, token }
}
