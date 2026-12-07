/**
 * What this browser can do for "Connect Campus Virtual": handle `web+campuspulse` links (the way
 * Moodle's answer comes back), registering CampusPulse for them, and remembering that the browser
 * has asked the student about it once.
 */
import { callbackPath, handlerScheme } from './launch'

/**
 * Whether this browser can receive Moodle's answer: `navigator.registerProtocolHandler` works in
 * desktop Chrome, Edge and Firefox (and only on https or localhost). Safari has no such function;
 * phone browsers either have none or ignore it, so they are ruled out by name too.
 */
export function canConnectHere(): boolean {
  if (typeof window === 'undefined' || !window.isSecureContext) return false
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } }
  if (typeof nav.registerProtocolHandler !== 'function') return false
  if (nav.userAgentData?.mobile) return false
  return !/Android|iPhone|iPad|iPod|Mobi/i.test(nav.userAgent)
}

/**
 * Asks the browser to open `web+campuspulse` links on our callback route. The first time, the
 * browser asks the student (Chrome and Edge: a bubble by the address bar; Firefox: a bar at the
 * top). The call never says what they answered, and asking again once allowed changes nothing.
 * False when the browser refused the call itself.
 */
export function registerHandler(): boolean {
  try {
    navigator.registerProtocolHandler(
      handlerScheme,
      `${window.location.origin}${callbackPath}#u=%s`,
    )
    return true
  } catch {
    return false
  }
}

const offeredKey = 'campuspulse.campusVirtualHandlerOffered'

/** Whether this browser already asked the student about our links (so the explanation can go). */
export function handlerOffered(): boolean {
  try {
    return localStorage.getItem(offeredKey) === '1'
  } catch {
    return false
  }
}

export function setHandlerOffered(offered: boolean) {
  try {
    if (offered) localStorage.setItem(offeredKey, '1')
    else localStorage.removeItem(offeredKey)
  } catch {
    // Storage blocked: the explanation shows every time, which is only longer.
  }
}

/** Which settings to point at when the links were blocked. */
export type BrowserFamily = 'firefox' | 'edge' | 'chrome'

export function browserFamily(): BrowserFamily {
  const agent = navigator.userAgent
  if (/Firefox\//.test(agent)) return 'firefox'
  if (/Edg\//.test(agent)) return 'edge'
  return 'chrome'
}
