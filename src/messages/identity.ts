import type { InfiniteData } from '@tanstack/react-query'
import { convRef, dmRef, parseRef, type PanelRef } from '../activities/refs'
import { queryClient } from '../api/queryClient'
import {
  conversationKey,
  type ChatConversation,
  type ChatConversationDetail,
  type ChatConversationPage,
} from '../api/useCvChat'
import { otherOf } from './model'

/**
 * One identity per conversation in the workspace (#101): a private conversation is the person,
 * `dm:<userId>` (it exists before the first message, and the person card, staff rows and people
 * picker know only the person); groups and notes to self are `conv:<id>`.
 */
export const refOfConversation = (conversation: ChatConversation): PanelRef => {
  const other = otherOf(conversation)
  return other ? dmRef(other.id) : convRef(conversation.id)
}

/** A conversation as this tab last read it (its own page, else a list's row). */
function cachedConversation(id: string): ChatConversation | null {
  return (
    queryClient.getQueryData<InfiniteData<ChatConversationDetail>>(conversationKey(id))?.pages[0]
      ?.conversation ??
    queryClient
      .getQueriesData<InfiniteData<ChatConversationPage>>({
        queryKey: ['campusVirtual', 'conversations'],
      })
      .flatMap(([, data]) => data?.pages ?? [])
      .flatMap((page) => page.conversations)
      .find((c) => c.id === id) ??
    null
  )
}

/** `conv:<id>` of a private conversation the cache knows → `dm:<userId>`; anything else as is. */
export function canonicalRef(ref: PanelRef): PanelRef {
  const parsed = parseRef(ref)
  if (parsed?.kind !== 'conv') return ref
  const known = cachedConversation(parsed.id)
  return known ? refOfConversation(known) : ref
}

/** The private conversation with a person, if a list or page in the cache has it. */
export function conversationIdWith(userId: string): string | null {
  return (
    queryClient
      .getQueriesData<InfiniteData<ChatConversationPage>>({
        queryKey: ['campusVirtual', 'conversations'],
      })
      .flatMap(([, data]) => data?.pages ?? [])
      .flatMap((page) => page.conversations)
      .find((c) => otherOf(c)?.id === userId)?.id ?? null
  )
}
