import { useSyncExternalStore } from 'react'

/**
 * Drafts kept while the page is open (closing the panel keeps them), by what they answer: the
 * forum (a new discussion), a post (a reply) or a post being edited.
 */
const drafts = new Map<string, { subject: string; message: string; files: File[] }>()
const listeners = new Set<() => void>()
const empty = { subject: '', message: '', files: [] as File[] }

export function setDraft(key: string, draft: typeof empty | null) {
  if (draft) drafts.set(key, draft)
  else drafts.delete(key)
  for (const listener of listeners) listener()
}

export function useDraft(key: string, initial: string) {
  const draft = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => drafts.get(key) ?? null,
  )
  return draft ?? { ...empty, message: initial }
}

/** How many posts were started and not posted. */
export const startedPosts = () =>
  [...drafts.values()].filter(
    ({ subject, message, files }) => `${subject}${message}`.trim() !== '' || files.length > 0,
  ).length
