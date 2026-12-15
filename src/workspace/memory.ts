import { parseRef, type PanelRef } from '../activities/refs'
import type { Box } from './layout'

/**
 * The kinds of panel the workspace remembers an arrangement for (#177): course materials (an
 * activity or file), messages, announcements and discussions, grades, the student's own
 * deadlines, and the inbox. Each keeps where the student last put one (docked or floating), its
 * docked width and its floating box, so the next one of that kind opens the same way.
 */
export type PanelKind = 'materials' | 'messages' | 'news' | 'grades' | 'deadline' | 'notifications'

export interface KindMemory {
  mode?: 'dock' | 'float'
  /** The docked column's width. */
  width?: number
  /** The floating box: where it was and its size. */
  box?: Box
}

export type PanelMemory = Partial<Record<PanelKind, KindMemory>>

export function kindOf(ref: PanelRef): PanelKind | null {
  switch (parseRef(ref)?.kind) {
    case 'cm':
    case 'file':
      return 'materials'
    case 'conv':
    case 'dm':
      return 'messages'
    case 'news':
    case 'discussion':
      return 'news'
    case 'grades':
      return 'grades'
    case 'deadline':
      return 'deadline'
    case 'notifications':
      return 'notifications'
    default:
      return null
  }
}

/** Kept on this device (localStorage), per account: it outlives the tab, unlike the layout. */
const memoryKey = (userId: string | undefined) => `campuspulse.panels.${userId ?? 'none'}`

const isBox = (value: unknown): value is Box =>
  !!value &&
  typeof value === 'object' &&
  ['x', 'y', 'w', 'h'].every((key) => Number.isFinite((value as Record<string, unknown>)[key]))

export function loadMemory(userId: string | undefined): PanelMemory {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(memoryKey(userId)) ?? 'null')
    if (!value || typeof value !== 'object') return {}
    const memory: PanelMemory = {}
    for (const [kind, entry] of Object.entries(value as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object') continue
      const { mode, width, box } = entry as Record<string, unknown>
      memory[kind as PanelKind] = {
        mode: mode === 'dock' || mode === 'float' ? mode : undefined,
        width: typeof width === 'number' && Number.isFinite(width) ? width : undefined,
        box: isBox(box) ? box : undefined,
      }
    }
    return memory
  } catch {
    return {}
  }
}

export function saveMemory(userId: string | undefined, memory: PanelMemory) {
  try {
    localStorage.setItem(memoryKey(userId), JSON.stringify(memory))
  } catch {
    // storage blocked: remembered for this page load
  }
}
