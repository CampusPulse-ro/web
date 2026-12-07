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

/** Every draft on this device (sign-out). */
export function forgetDrafts() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(prefix)) localStorage.removeItem(key)
  } catch {
    // Storage blocked: nothing was kept.
  }
}
