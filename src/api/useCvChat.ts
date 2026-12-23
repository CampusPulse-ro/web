import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { afterWrite } from './once'
import { queryClient } from './queryClient'
import type { components } from './schema'

type Schemas = components['schemas']
export type ChatConversation = Schemas['ChatConversation']
export type ChatConversationKind = Schemas['ChatConversationKind']
export type ChatConversationPage = Schemas['ChatConversationPage']
export type ChatConversationDetail = Schemas['ChatConversationDetail']
export type ChatMessage = Schemas['ChatMessage']
export type ChatPerson = Schemas['ChatPerson']
export type ChatPersonDetail = Schemas['ChatPersonDetail']
export type ChatContactRequest = Schemas['ChatContactRequest']
export type CvUnread = Schemas['CampusVirtualUnread']

/** Moodle's limit for one message: 4096 bytes of UTF-8 (not characters). */
export const MAX_MESSAGE_BYTES = 4096
export const messageBytes = (text: string) => new TextEncoder().encode(text).length

const root = 'campusVirtual'
export type ConversationFilter = 'all' | 'unread' | 'starred'
export const conversationsKey = (filter: ConversationFilter) =>
  [root, 'conversations', filter] as const
export const conversationKey = (id: string) => [root, 'conversation', id] as const
export const personKey = (userId: string) => [root, 'person', userId] as const
export const peopleKey = (q: string) => [root, 'people', q] as const
export const contactRequestsKey = [root, 'contactRequests'] as const
export const unreadKey = [root, 'unread'] as const

/** `GET /me/campus-virtual/conversations`: 50 a page, the latest activity first. */
export function useConversations(filter: ConversationFilter, enabled = true) {
  return useInfiniteQuery({
    queryKey: conversationsKey(filter),
    enabled,
    initialPageParam: 0,
    getNextPageParam: (last: ChatConversationPage, pages) => (last.more ? pages.length : undefined),
    queryFn: async ({ pageParam, signal }): Promise<ChatConversationPage> =>
      unwrap(
        await api.GET('/me/campus-virtual/conversations', {
          params: { query: { filter, page: pageParam } },
          signal,
        }),
      ),
  })
}

/**
 * A conversation and its messages, 20 a page: page 0 is the latest, page 1 the 20 before. Pages
 * come newest first in `data.pages`; each page's messages are oldest first.
 */
export function useConversation(id: string | null) {
  return useInfiniteQuery({
    queryKey: conversationKey(id ?? ''),
    enabled: id !== null,
    initialPageParam: 0,
    getNextPageParam: (last: ChatConversationDetail, pages) =>
      last.more ? pages.length : undefined,
    queryFn: async ({ pageParam, signal }): Promise<ChatConversationDetail> =>
      unwrap(
        await api.GET('/me/campus-virtual/conversations/{conversationId}', {
          params: { path: { conversationId: Number(id) }, query: { page: pageParam } },
          signal,
        }),
      ),
  })
}

/** Every loaded message, oldest first, once each. */
export function messagesOf(data: InfiniteData<ChatConversationDetail> | undefined): ChatMessage[] {
  const seen = new Set<string>()
  const all: ChatMessage[] = []
  for (const page of [...(data?.pages ?? [])].reverse())
    for (const message of page.messages)
      if (!seen.has(message.id)) {
        seen.add(message.id)
        all.push(message)
      }
  return all
}

/** A sent message's answer (the conversation's latest page) becomes page 0; older pages stay. */
function putLatest(detail: ChatConversationDetail) {
  queryClient.setQueryData<InfiniteData<ChatConversationDetail>>(
    conversationKey(detail.conversation.id),
    (old) =>
      old
        ? { ...old, pages: [detail, ...old.pages.slice(1)] }
        : { pages: [detail], pageParams: [0] },
  )
  patchConversation(detail.conversation)
}

/** One conversation as it is now, in every list that has it. */
export function patchConversation(conversation: ChatConversation) {
  queryClient.setQueriesData<InfiniteData<ChatConversationPage>>(
    { queryKey: [root, 'conversations'] },
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          conversations: page.conversations.map((c) =>
            c.id === conversation.id ? { ...conversation } : c,
          ),
        })),
      },
  )
}

const refreshLists = () => {
  void queryClient.invalidateQueries({ queryKey: [root, 'conversations'] })
  void queryClient.invalidateQueries({ queryKey: unreadKey })
}

/** The messages this tab has of a conversation (none if it was never opened here). */
export const knownMessages = (conversationId: string): ChatMessage[] =>
  messagesOf(
    queryClient.getQueryData<InfiniteData<ChatConversationDetail>>(conversationKey(conversationId)),
  )

/** A message is there, but couldn't be read: the conversation (null: one not known yet) is read again. */
export function forgetLatest(conversationId: string | null) {
  void queryClient.invalidateQueries({
    queryKey: conversationId ? conversationKey(conversationId) : [root, 'person'],
  })
  refreshLists()
}

/** The conversation's latest messages, read now. */
export async function readLatest(conversationId: string): Promise<ChatMessage[]> {
  const detail = unwrap(
    await api.GET('/me/campus-virtual/conversations/{conversationId}', {
      params: { path: { conversationId: Number(conversationId) }, query: { page: 0 } },
    }),
  )
  putLatest(detail)
  return detail.messages
}

/** The private conversation with a person, read now; null while there is none. */
export async function conversationIdOf(userId: string): Promise<string | null> {
  const person = unwrap(
    await api.GET('/me/campus-virtual/people/{userId}', {
      params: { path: { userId: Number(userId) } },
    }),
  )
  queryClient.setQueryData(personKey(userId), person)
  return person.conversationId
}

/** `POST …/messages`: sends; answers the conversation's latest page. */
export async function sendMessage(conversationId: string, text: string) {
  const detail = unwrap(
    await api.POST('/me/campus-virtual/conversations/{conversationId}/messages', {
      params: { path: { conversationId: Number(conversationId) } },
      body: { text },
    }),
  )
  putLatest(detail)
  refreshLists()
  return detail
}

/** `POST …/conversations`: the first message to a person, which makes the conversation. */
export async function startConversation(userId: string, text: string) {
  const detail = unwrap(
    await api.POST('/me/campus-virtual/conversations', { body: { userId, text } }),
  )
  putLatest(detail)
  queryClient.setQueryData<ChatPersonDetail>(personKey(userId), (old) =>
    old ? { ...old, conversationId: detail.conversation.id } : old,
  )
  refreshLists()
  return detail
}

/**
 * `POST …/read` when the conversation is shown (Sebastian's decision): read on Campus Virtual
 * too. The lists and the badge follow at once.
 */
export async function markConversationRead(conversation: ChatConversation) {
  if (conversation.unread === 0) return
  afterWrite(
    await api.POST('/me/campus-virtual/conversations/{conversationId}/read', {
      params: { path: { conversationId: Number(conversation.id) } },
    }),
    refreshLists,
  )
  patchConversation({ ...conversation, unread: 0 })
  queryClient.setQueryData<InfiniteData<ChatConversationDetail>>(
    conversationKey(conversation.id),
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          conversation: { ...page.conversation, unread: 0 },
        })),
      },
  )
  queryClient.setQueryData<CvUnread>(unreadKey, (old) =>
    old ? { ...old, messages: Math.max(0, old.messages - 1) } : old,
  )
}

/** Star or mute (on: `PUT`, off: `DELETE`); answers the conversation. */
export async function setConversationFlag(
  conversation: ChatConversation,
  flag: 'star' | 'mute',
  on: boolean,
) {
  const params = { params: { path: { conversationId: Number(conversation.id) } } }
  const path =
    flag === 'star'
      ? ('/me/campus-virtual/conversations/{conversationId}/star' as const)
      : ('/me/campus-virtual/conversations/{conversationId}/mute' as const)
  const answer = afterWrite(
    on ? await api.PUT(path, params) : await api.DELETE(path, params),
    refreshLists,
  ) ?? { ...conversation, [flag === 'star' ? 'starred' : 'muted']: on }
  patchConversation(answer)
  queryClient.setQueryData<InfiniteData<ChatConversationDetail>>(
    conversationKey(conversation.id),
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((page) => ({ ...page, conversation: answer })),
      },
  )
  if (flag === 'star') void queryClient.invalidateQueries({ queryKey: conversationsKey('starred') })
  return answer
}

/** Deletes the conversation for the student only. */
export async function deleteConversation(id: string) {
  afterWrite(
    await api.DELETE('/me/campus-virtual/conversations/{conversationId}', {
      params: { path: { conversationId: Number(id) } },
    }),
    refreshLists,
  )
  queryClient.removeQueries({ queryKey: conversationKey(id) })
  queryClient.setQueriesData<ChatPersonDetail>({ queryKey: [root, 'person'] }, (old) =>
    old && old.conversationId === id ? { ...old, conversationId: null } : old,
  )
  refreshLists()
}

/** People who share a course, teaching staff first (`q` from 2 letters). */
export function usePeople(q: string) {
  const query = q.trim()
  return useQuery({
    queryKey: peopleKey(query),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/people', { params: { query: { q: query } }, signal }),
      ).people,
  })
}

/** A person's card: messaging state, email where one was found, shared courses, the conversation. */
export function usePerson(userId: string | null) {
  return useQuery({
    queryKey: personKey(userId ?? ''),
    enabled: userId !== null,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/people/{userId}', {
          params: { path: { userId: Number(userId) } },
          signal,
        }),
      ),
  })
}

/** What a write about a person answered (null: it was made, and they have to be read again). */
function putPerson(userId: string, detail: ChatPersonDetail | null) {
  if (detail) queryClient.setQueryData(personKey(detail.person.id), detail)
  else void queryClient.invalidateQueries({ queryKey: personKey(userId) })
  void queryClient.invalidateQueries({ queryKey: [root, 'conversations'] })
  void queryClient.invalidateQueries({ queryKey: [root, 'conversation'] })
}

export async function setBlocked(userId: string, blocked: boolean) {
  const params = { params: { path: { userId: Number(userId) } } }
  const detail = afterWrite(
    blocked
      ? await api.PUT('/me/campus-virtual/people/{userId}/block', params)
      : await api.DELETE('/me/campus-virtual/people/{userId}/block', params),
    refreshLists,
  )
  putPerson(userId, detail)
  return detail
}

export function useContactRequests(enabled = true) {
  return useQuery({
    queryKey: contactRequestsKey,
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/me/campus-virtual/contact-requests', { signal })),
  })
}

export async function sendContactRequest(userId: string) {
  const detail = afterWrite(
    await api.POST('/me/campus-virtual/contact-requests', { body: { userId } }),
    refreshLists,
  )
  putPerson(userId, detail)
  return detail
}

export async function answerContactRequest(userId: string, accept: boolean) {
  const params = { params: { path: { userId: Number(userId) } } }
  const detail = afterWrite(
    accept
      ? await api.POST('/me/campus-virtual/contact-requests/{userId}/accept', params)
      : await api.POST('/me/campus-virtual/contact-requests/{userId}/decline', params),
    refreshLists,
  )
  queryClient.setQueryData<ChatContactRequest[]>(contactRequestsKey, (old) =>
    old?.filter((request) => request.from.id !== userId),
  )
  putPerson(userId, detail)
  return detail
}

/**
 * The badges (`GET /me/campus-virtual/unread`): unread conversations and notifications, from the
 * API's last look at Campus Virtual (no call there). Read every minute while the tab is visible;
 * it also tells the API the student is here, so it looks more often.
 */
export function useUnread(enabled: boolean) {
  return useQuery({
    queryKey: unreadKey,
    enabled,
    staleTime: 20_000,
    refetchInterval: () => (document.visibilityState === 'visible' ? 60_000 : false),
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/campus-virtual/unread', { signal })),
  })
}
