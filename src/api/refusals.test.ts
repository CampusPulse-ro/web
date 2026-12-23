import { afterEach, expect, it, vi } from 'vitest'
import { deleteConversation, markConversationRead, type ChatConversation } from './useCvChat'
import { markNotificationsRead } from './useNotifications'

afterEach(() => void vi.unstubAllGlobals())

/** The client doesn't throw on a refusal by itself: each of these said "done" after a 502. */
it.each([
  ['deleting a conversation', () => deleteConversation('7')],
  [
    'marking one read',
    () => markConversationRead({ id: '7', unread: 2 } as unknown as ChatConversation),
  ],
  ['marking notifications read', () => markNotificationsRead({ all: true })],
])('%s fails when the API refuses it', async (_what, act) => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('<h1>502</h1>', { status: 502 })))
  await expect(act()).rejects.toMatchObject({ status: 502 })
})
