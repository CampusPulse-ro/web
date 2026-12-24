/**
 * Messages on their way, the phone app's rules (`mobile/src/messages/outbox.ts`): shown at once,
 * sent in order, and never lost. They are kept in the browser until Campus Virtual has them, so
 * closing the conversation or the page loses nothing; one that didn't go says so, with Try again.
 *
 * A message is never sent twice: after a request without an answer (`mayHaveHappened`) the
 * conversation is read again before it is called not sent, and once more before it is sent again.
 * Every tab shows the same ones, and a lock lets one tab at a time send in a conversation.
 */
import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import type { PanelRef } from '../activities/refs'
import { ApiError } from '../api/client'
import { campusVirtualSaidNo, LOOK_AFTER, fateOf, sameWords, wait } from '../api/once'
import { serverNow } from '../api/serverTime'
import {
  conversationIdOf,
  forgetLatest,
  knownMessages,
  readLatest,
  sendMessage,
  startConversation,
  type ChatMessage,
} from '../api/useCvChat'

export interface Pending {
  id: string
  text: string
  /** Sending, or not sent: refused, or it never arrived. */
  state: 'sending' | 'failed'
  /** It may have arrived, or may still: look before it is sent again. */
  unsure: boolean
  /** Campus Virtual couldn't be read to say. */
  unread: boolean
  /** Campus Virtual didn't take it. */
  refused: boolean
  /** Too many at once: from when it can be sent again (ms). */
  retryAt?: number | null
  /** The newest message the conversation had then: only what is newer may be this one. */
  after: number
  /** When it was written (ms, this device's clock). */
  at: number
  /** When it last went out, by the server's clock (ms); null when that wasn't known. */
  wentAt?: number | null
}

/** Where a message goes: a conversation, or a person there is none with yet. */
export interface Recipient {
  /** Its panel: `dm:<userId>` or `conv:<id>`. */
  ref: PanelRef
  conversationId: string | null
  userId: string | null
  name: string
}

interface Box {
  to: Recipient
  list: Pending[]
}

const PREFIX = 'campuspulse.outbox.'
const none: Pending[] = []
const listeners = new Set<() => void>()
/** Where the browser keeps nothing (blocked, full): for as long as the page lives. */
const memory = new Map<string, string>()
const parsed = new Map<string, { raw: string; box: Box }>()
let counter = 0

function rawOf(ref: PanelRef): string | null {
  try {
    return memory.get(ref) ?? localStorage.getItem(PREFIX + ref)
  } catch {
    return null
  }
}

function boxOf(ref: PanelRef): Box | null {
  const raw = rawOf(ref)
  if (raw === null) return null
  const last = parsed.get(ref)
  if (last?.raw === raw) return last.box
  try {
    const box = JSON.parse(raw) as Box
    parsed.set(ref, { raw, box })
    return box
  } catch {
    return null
  }
}

/** Every conversation something waits in. */
function waitingRefs(): PanelRef[] {
  const refs = new Set(memory.keys())
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(PREFIX)) refs.add(key.slice(PREFIX.length))
  } catch {
    // Only what the page keeps.
  }
  return [...refs] as PanelRef[]
}

const listOf = (ref: PanelRef) => boxOf(ref)?.list ?? none
const find = (ref: PanelRef, id: string) => listOf(ref).find((item) => item.id === id)

function put(to: Recipient, list: Pending[]) {
  const raw = list.length > 0 ? JSON.stringify({ to, list } satisfies Box) : null
  try {
    memory.delete(to.ref)
    if (raw === null) localStorage.removeItem(PREFIX + to.ref)
    else localStorage.setItem(PREFIX + to.ref, raw)
  } catch {
    if (raw !== null) memory.set(to.ref, raw)
  }
  for (const listener of listeners) listener()
}

/** Changes one that is still there: it may have been given up, or signed out of, meanwhile. */
function patch(ref: PanelRef, id: string, change: Partial<Pending>) {
  const box = boxOf(ref)
  if (box && find(ref, id))
    put(
      box.to,
      box.list.map((item) => (item.id === id ? { ...item, ...change } : item)),
    )
}

function drop(ref: PanelRef, id: string) {
  const box = boxOf(ref)
  if (box)
    put(
      box.to,
      box.list.filter((item) => item.id !== id),
    )
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(PREFIX)) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** What waits in a conversation, oldest first. */
export const useOutbox = (ref: PanelRef): Pending[] =>
  useSyncExternalStore(subscribe, () => listOf(ref))

/** How many messages wait, in every conversation: being sent, or not sent. */
export const waitingMessages = () =>
  waitingRefs().reduce((count, ref) => count + listOf(ref).length, 0)

type NotSent = Partial<Record<PanelRef, string>>
let notSent: NotSent = {}

/** The conversations with a message that didn't go, and its text (the last one's). */
export const useNotSent = (): NotSent =>
  useSyncExternalStore(subscribe, () => {
    const now: NotSent = {}
    for (const ref of waitingRefs()) {
      const failed = listOf(ref).findLast((pending) => pending.state === 'failed')
      if (failed) now[ref] = failed.text
    }
    // The same object while nothing changed, as React asks.
    if (JSON.stringify(now) !== JSON.stringify(notSent)) notSent = now
    return notSent
  })

const failures = new Set<(to: Recipient) => void>()
/** A message didn't go (its conversation may be closed by then). */
export function onNotSent(listener: (to: Recipient) => void) {
  failures.add(listener)
  return () => {
    failures.delete(listener)
  }
}

/** Campus Virtual's clock may be a little behind our server's. */
const CLOCKS_APART = 2 * 60_000

/**
 * The message as Campus Virtual has it, or undefined: newer than what the conversation had, and not
 * from before this one went out (an older "yes" isn't it, though the copy here didn't have it).
 * Without the server's time the order alone says it: this device's clock may be wrong.
 */
export function arrived(
  pending: Pick<Pending, 'text' | 'after' | 'at' | 'wentAt'>,
  messages: Pick<ChatMessage, 'id' | 'own' | 'text' | 'sentAt'>[],
) {
  const since = pending.wentAt ?? (pending.after > 0 ? null : pending.at)
  return messages.find(
    (message) =>
      message.own &&
      sameWords(message.text, pending.text) &&
      Number(message.id) > pending.after &&
      (since === null || message.sentAt === null
        ? pending.after > 0
        : Date.parse(message.sentAt) >= since - CLOCKS_APART),
  )
}

const newest = (messages: Pick<ChatMessage, 'id'>[]) =>
  messages.reduce((latest, message) => Math.max(latest, Number(message.id)), 0)

const queues = new Map<PanelRef, Promise<unknown>>()

/** One at a time in each conversation, over every tab, in the order they were written. */
function inTurn(ref: PanelRef, work: () => Promise<void>): Promise<void> {
  if (typeof navigator !== 'undefined' && 'locks' in navigator)
    return navigator.locks.request(PREFIX + ref, work) as Promise<void>
  const turn = (queues.get(ref) ?? Promise.resolve()).then(work)
  queues.set(
    ref,
    turn.catch(() => undefined),
  )
  return turn
}

/** The conversation a first message made, once known. */
const made = new Map<PanelRef, string>()

async function look(to: Recipient, pending: Pending): Promise<boolean> {
  const id =
    to.conversationId ?? made.get(to.ref) ?? (to.userId && (await conversationIdOf(to.userId)))
  if (!id) return false
  made.set(to.ref, id)
  return arrived(pending, await readLatest(id)) !== undefined
}

async function deliver(to: Recipient, id: string) {
  const pending = find(to.ref, id)
  if (!pending) return
  const fail = (change: Partial<Pending>) => {
    if (!find(to.ref, id)) return
    patch(to.ref, id, { state: 'failed', unread: false, ...change })
    for (const listener of failures) listener(to)
  }
  if (!onlineManager.isOnline()) return fail({})
  if (pending.unsure) {
    try {
      if (await look(to, pending)) return drop(to.ref, id)
    } catch {
      return fail({ unread: true })
    }
    // Given up while it was looked for.
    if (!find(to.ref, id)) return
    patch(to.ref, id, { unsure: false })
  }
  const known = to.conversationId ?? made.get(to.ref) ?? null
  const after = Math.max(pending.after, newest(known ? knownMessages(known) : []))
  const wentAt = serverNow()
  const went = { ...pending, after, wentAt }
  // From here it may have arrived: a page that is closed now looks when it is opened again.
  patch(to.ref, id, { after, wentAt, unsure: true })
  try {
    if (known) await sendMessage(known, pending.text)
    else if (to.userId)
      made.set(to.ref, (await startConversation(to.userId, pending.text)).conversation.id)
    drop(to.ref, id)
  } catch (error) {
    const fate = fateOf(error)
    if (fate === 'made') {
      // Read for the conversation to show it, now or when it is opened again.
      if (!(await look(to, went).catch(() => false))) forgetLatest(known)
      return drop(to.ref, id)
    }
    if (fate === 'not')
      return fail({
        unsure: false,
        refused: campusVirtualSaidNo(error),
        retryAt: error instanceof ApiError ? error.retryAt : null,
      })
    for (const pause of LOOK_AFTER) {
      await wait(pause)
      try {
        if (await look(to, went)) return drop(to.ref, id)
      } catch {
        return fail({ unread: true })
      }
    }
    // It may still arrive late: Try again looks first.
    fail({ unsure: true })
  }
}

/** Sends a message: it shows at once, and goes after the ones before it. */
export function send(to: Recipient, text: string) {
  const id = `${Date.now().toString(36)}${(counter++).toString(36)}`
  const known = to.conversationId ?? made.get(to.ref)
  put(to, [
    ...listOf(to.ref),
    {
      id,
      text,
      state: 'sending',
      unsure: false,
      unread: false,
      refused: false,
      after: newest(known ? knownMessages(known) : []),
      at: Date.now(),
    },
  ])
  void inTurn(to.ref, () => deliver(to, id))
}

export function tryAgain(to: Recipient, id: string) {
  patch(to.ref, id, { state: 'sending', refused: false, retryAt: null })
  void inTurn(to.ref, () => deliver(to, id))
}

/** The student gives it up. */
export const discard = (ref: PanelRef, id: string) => drop(ref, id)

/** What the conversation shows now: an unsent one that is there after all goes from the list. */
export function reconcile(ref: PanelRef, messages: ChatMessage[]) {
  for (const pending of listOf(ref))
    if (pending.state === 'failed' && pending.unsure && arrived(pending, messages))
      drop(ref, pending.id)
}

/**
 * The page is opened: what was being sent when one was closed. One that another tab is sending now
 * has the lock until it is done; any other never left, or has to be looked for, and says so.
 */
export function resumeOutbox() {
  for (const ref of waitingRefs()) {
    const box = boxOf(ref)
    const cutShort = box?.list.filter((pending) => pending.state === 'sending') ?? []
    if (!box || cutShort.length === 0) continue
    void inTurn(ref, async () => {
      for (const { id } of cutShort) {
        const pending = find(ref, id)
        if (pending?.state !== 'sending') continue
        const there = pending.unsure && (await look(box.to, pending).catch(() => null))
        if (there) drop(ref, id)
        else if (find(ref, id)) {
          patch(ref, id, { state: 'failed', unread: there === null })
          for (const listener of failures) listener(box.to)
        }
      }
    })
  }
}
