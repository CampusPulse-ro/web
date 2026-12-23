import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { queryClient } from './queryClient'
import type { components } from './schema'
import { unreadKey, type CvUnread } from './useCvChat'

type Schemas = components['schemas']
export type NotificationItem = Schemas['NotificationItem']
export type NotificationKind = Schemas['NotificationKind']
export type NotificationPage = Schemas['NotificationPage']
export type NotificationSettings = Schemas['NotificationSettingsBody']

export const notificationsKey = ['me', 'notifications'] as const
export const notificationSettingsKey = ['me', 'notificationSettings'] as const

/** CampusPulse's inbox (`GET /me/notifications`): 50 a page, newest first; kept 90 days. */
export function useNotifications(enabled = true) {
  return useInfiniteQuery({
    queryKey: notificationsKey,
    enabled,
    initialPageParam: null as string | null,
    getNextPageParam: (last: NotificationPage) =>
      last.more && last.items.length ? last.items[last.items.length - 1].id : undefined,
    queryFn: async ({ pageParam, signal }): Promise<NotificationPage> =>
      unwrap(
        await api.GET('/me/notifications', {
          params: { query: { before: pageParam ?? undefined } },
          signal,
        }),
      ),
  })
}

/** Marks some items read (or all); the inbox and the bell follow at once. */
export async function markNotificationsRead(which: { ids: string[] } | { all: true }) {
  const all = 'all' in which
  if (!all && which.ids.length === 0) return
  unwrap(
    await api.POST('/me/notifications/read', {
      body: all ? { ids: [], all: true } : { ids: which.ids, all: false },
    }),
  )
  const ids = all ? null : new Set(which.ids)
  let marked = 0
  queryClient.setQueryData<InfiniteData<NotificationPage>>(notificationsKey, (old) => {
    if (!old) return old
    return {
      ...old,
      pages: old.pages.map((page) => ({
        ...page,
        unread: all ? 0 : page.unread,
        items: page.items.map((item) => {
          if (item.read || (ids && !ids.has(item.id))) return item
          marked++
          return { ...item, read: true }
        }),
      })),
    }
  })
  queryClient.setQueryData<CvUnread>(unreadKey, (old) =>
    old ? { ...old, notifications: all ? 0 : Math.max(0, old.notifications - marked) } : old,
  )
  void queryClient.invalidateQueries({ queryKey: unreadKey })
}

/** Which kinds are pushed to the student's devices (the inbox keeps every kind). */
export function useNotificationSettings() {
  return useQuery({
    queryKey: notificationSettingsKey,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/notification-settings', { signal })),
  })
}

export async function saveNotificationSettings(settings: NotificationSettings) {
  const saved = unwrap(await api.PUT('/me/notification-settings', { body: settings }))
  queryClient.setQueryData(notificationSettingsKey, saved)
  return saved
}
