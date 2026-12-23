import { createContext, useContext } from 'react'
import type { PanelRef } from '../activities/refs'
import type { Source } from './flight'
import type { Zone } from './geometry'
import { emptyLayout, type Box, type Layout } from './layout'

/** The id of a panel's title (its heading, focused when it opens). */
export const panelTitleId = (ref: PanelRef) => `panel-title-${ref.replace(/[^a-zA-Z0-9-]/g, '-')}`

/** What a panel has just grown out of. */
export interface Origin {
  source: Source
  at: number
}

export type WindowClass = 'compact' | 'medium' | 'expanded'

/** On the phone, whether the screen this is on is under another one: open, but not seen. */
export const CoveredContext = createContext(false)

/** Where a leaving panel goes: back into its row, or into its chip on the shelf. */
export type Exit = { to: 'row'; row: Element; source: Source } | { to: 'shelf' }

export interface WorkspaceApi {
  layout: Layout
  windowClass: WindowClass
  /**
   * Opens (or focuses, if open) a panel; `from` is the row it opens from (the flight's start).
   * With a `slot`, the panel that slot opened last shows it instead, if still open (#175).
   */
  open: (ref: PanelRef, from?: HTMLElement | null, options?: { slot?: string }) => void
  /** What a panel's Back returns to: the panel it replaced in its slot, if any. */
  backOf: (ref: PanelRef) => PanelRef | null
  back: (ref: PanelRef) => void
  /** The panel's frame: the same while it shows another ref in its slot (and Back). */
  frameKey: (ref: PanelRef) => string
  close: (ref: PanelRef) => void
  /** The same panel under another ref (one identity per conversation, #101). */
  rename: (from: PanelRef, to: PanelRef) => void
  /** Brings an open panel forward and focuses its title (restoring it from the shelf). */
  focus: (ref: PanelRef) => void
  minimise: (ref: PanelRef) => void
  float: (ref: PanelRef, box?: Box) => void
  dockRight: (ref: PanelRef) => void
  dockBeside: (ref: PanelRef, target: PanelRef) => void
  stackBelow: (ref: PanelRef, target: PanelRef) => void
  maximise: (ref: PanelRef | null) => void
  resizeColumn: (index: number, width: number) => void
  setSplit: (index: number, split: number, height: number) => void
  moveFloat: (ref: PanelRef, box: Box) => void
  /** The panel was focused or clicked: it is the most recent (and in front, if floating). */
  touch: (ref: PanelRef) => void
  lastFocus: (ref: PanelRef) => number
  /** Where a panel that has just opened came from (the row's rectangle), if it was just now. */
  takeOrigin: (ref: PanelRef) => Origin | null
  /** Where a panel leaving the screen goes: back to its row (if on screen when it closed), or
   * into the shelf (minimised). Null: it slides out. */
  exitTo: (ref: PanelRef) => Exit | null
  /** Each focus of an open panel flashes its header: this counts them. */
  flashes: Record<string, number>
  /** Says something in the workspace's polite live region. */
  announce: (text: string) => void
  /** Where a dragged panel would land, shown while dragging. */
  snap: Box | null
  /** Shows where `ref` lands if dropped in `zone` (null: nothing shown). */
  previewDrop: (ref: PanelRef, zone: Zone | null) => void
}

const noop = () => {}

export const WorkspaceContext = createContext<WorkspaceApi>({
  layout: emptyLayout,
  windowClass: 'expanded',
  open: noop,
  close: noop,
  rename: noop,
  backOf: () => null,
  back: noop,
  frameKey: (ref) => ref,
  focus: noop,
  minimise: noop,
  float: noop,
  dockRight: noop,
  dockBeside: noop,
  stackBelow: noop,
  maximise: noop,
  resizeColumn: noop,
  setSplit: noop,
  moveFloat: noop,
  touch: noop,
  lastFocus: () => 0,
  takeOrigin: () => null,
  exitTo: () => null,
  flashes: {},
  announce: noop,
  snap: null,
  previewDrop: noop,
})

/**
 * Opening a panel, as one function that never changes (#191): a list's rows take it from here
 * instead of the whole workspace, so a panel opening, closing or moving doesn't render every row
 * again (a course page has dozens).
 */
export const OpenPanelContext = createContext<WorkspaceApi['open']>(noop)

export function useOpenPanel(): WorkspaceApi['open'] {
  return useContext(OpenPanelContext)
}

/** The app-wide workspace (`courses-ux/03`): open, arrange and close panels. */
export function useWorkspace(): WorkspaceApi {
  return useContext(WorkspaceContext)
}

/**
 * The page area beside the dock: its width, and whether it is wide enough for a page's two panes
 * (as an expanded window without panels, 1024 px less the rail). Pages lay themselves out by this
 * rather than by the window, since docked panels take width (`courses-ux-spec` §4.2).
 */
export interface PageArea {
  width: number
  wide: boolean
}

export const PageAreaContext = createContext<PageArea | null>(null)

/** The page area's width; outside the app frame, the window's. */
export function usePageArea(): PageArea {
  const area = useContext(PageAreaContext)
  if (area) return area
  const width = typeof window === 'undefined' ? 1440 : window.innerWidth
  return { width, wide: width >= 1024 }
}
