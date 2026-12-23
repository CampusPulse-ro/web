/**
 * Message drafts, per conversation, on this device (`courses-ux/08` §8.5): what was typed stays
 * when the panel closes or the page reloads, and a message that didn't go is never lost. Removed
 * at sign-out with the rest of the account's data on this device.
 */
const prefix = 'campuspulse.draft.'

export function readDraft(key: string): string {
  try {
    return localStorage.getItem(prefix + key) ?? ''
  } catch {
    return ''
  }
}

export function writeDraft(key: string, text: string) {
  try {
    if (text) localStorage.setItem(prefix + key, text)
    else localStorage.removeItem(prefix + key)
  } catch {
    // Storage blocked: the draft lives as long as the page.
  }
}

/** How many messages were started and not sent. */
export function startedMessages(): number {
  try {
    return Object.keys(localStorage).filter(
      (key) => key.startsWith(prefix) && localStorage.getItem(key)?.trim(),
    ).length
  } catch {
    return 0
  }
}
