import type { PanelRef } from '../activities/refs'

/**
 * Where the workspace's panels are on an expanded window (`courses-ux/03` §3.3), as plain data:
 * every change is a function from one layout to the next, so the rules (minimums, which panel
 * gives way) live in one place and the component only draws the result.
 *
 * - `columns`: docked panels, full-height columns at the right of the page area, left to right;
 *   a column holds one panel, or two stacked (`split` = the top one's share of the height).
 * - `floating`: panels above the page and the dock, back to front.
 * - `minimised`: chips on the shelf, with where each was (restoring puts it back there).
 * - `maximised`: the panel filling the page area and the dock, if one is.
 */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Column {
  refs: PanelRef[]
  width: number
  split: number
}

export type Placement =
  { kind: 'dock'; column: number; stacked: boolean; width: number } | { kind: 'float'; box: Box }

export interface Layout {
  columns: Column[]
  floating: { ref: PanelRef; box: Box }[]
  minimised: { ref: PanelRef; was: Placement }[]
  maximised: PanelRef | null
}

export const emptyLayout: Layout = { columns: [], floating: [], minimised: [], maximised: null }

/** The navigation rail's width: the page area starts after it. */
export const RAIL = 96
/** Space between columns, and around the dock. */
export const GUTTER = 16
export const COLUMN_MIN = 400
/** D's side panel width, and where resizing snaps. */
export const COLUMN_DEFAULT = 480
/** The page keeps at least this much beside the dock. */
export const PAGE_MIN = 480
export const FLOAT_DEFAULT = { w: 560, h: 640 }
export const FLOAT_MIN = { w: 360, h: 280 }
/** A stacked panel's least height. */
export const STACK_MIN = 200
/** How much of a floating panel's header stays inside the window. */
const KEEP_VISIBLE = 48
const HEADER = 56

/** The widest a column may be: 60 % of the window. */
export const columnMax = (viewport: number) => Math.max(COLUMN_MIN, Math.round(viewport * 0.6))

/** Every open panel: docked left to right, floating back to front, then the shelf. */
export function refsOf(layout: Layout): PanelRef[] {
  return [
    ...layout.columns.flatMap((column) => column.refs),
    ...layout.floating.map((item) => item.ref),
    ...layout.minimised.map((item) => item.ref),
  ]
}

export function placeOf(layout: Layout, ref: PanelRef): 'dock' | 'float' | 'min' | null {
  if (layout.columns.some((column) => column.refs.includes(ref))) return 'dock'
  if (layout.floating.some((item) => item.ref === ref)) return 'float'
  if (layout.minimised.some((item) => item.ref === ref)) return 'min'
  return null
}

/** The dock's width with its gutters (what the page area gives up), 0 without docked panels. */
export function dockWidth(layout: Layout): number {
  if (layout.columns.length === 0) return 0
  return layout.columns.reduce((sum, column) => sum + column.width + GUTTER, 0) + GUTTER
}

/** Takes a panel out of wherever it is (not the shelf), and says where that was. */
function detach(layout: Layout, ref: PanelRef): { layout: Layout; was: Placement | null } {
  const index = layout.columns.findIndex((column) => column.refs.includes(ref))
  if (index >= 0) {
    const column = layout.columns[index]
    const rest = column.refs.filter((item) => item !== ref)
    const was: Placement = {
      kind: 'dock',
      column: index,
      stacked: column.refs.indexOf(ref) === 1,
      width: column.width,
    }
    const columns =
      rest.length > 0
        ? layout.columns.map((item, i) =>
            i === index ? { ...item, refs: rest, split: 0.5 } : item,
          )
        : layout.columns.filter((_, i) => i !== index)
    return {
      layout: { ...layout, columns, maximised: layout.maximised === ref ? null : layout.maximised },
      was,
    }
  }
  const floating = layout.floating.find((item) => item.ref === ref)
  if (floating) {
    return {
      layout: {
        ...layout,
        floating: layout.floating.filter((item) => item.ref !== ref),
        maximised: layout.maximised === ref ? null : layout.maximised,
      },
      was: { kind: 'float', box: floating.box },
    }
  }
  return { layout, was: null }
}

function withoutShelf(layout: Layout, ref: PanelRef): Layout {
  return { ...layout, minimised: layout.minimised.filter((item) => item.ref !== ref) }
}

/**
 * A new panel docks as the rightmost column; then `fit` makes room (§3.3 "automatic
 * placement"). A panel already open is restored if minimised, and otherwise left where it is.
 */
/** How a panel that isn't open yet is placed: docked at a width, or floating in a box. */
export type OpenAs = { mode: 'dock'; width: number } | { mode: 'float'; box: Box }

export function openRef(
  layout: Layout,
  ref: PanelRef,
  as: OpenAs = { mode: 'dock', width: COLUMN_DEFAULT },
): Layout {
  const place = placeOf(layout, ref)
  if (place === 'min') return restore(layout, ref)
  if (place) return layout
  if (as.mode === 'float')
    return { ...layout, floating: [...layout.floating, { ref, box: as.box }] }
  return {
    ...layout,
    columns: [...layout.columns, { refs: [ref], width: as.width, split: 0.5 }],
  }
}

/**
 * The same panel under another ref (a conversation found to be private, #101), where it is; if
 * `to` is open already, `from` just closes (one panel per thing).
 */
export function rename(layout: Layout, from: PanelRef, to: PanelRef): Layout {
  if (from === to || !placeOf(layout, from)) return layout
  if (placeOf(layout, to)) return close(layout, from)
  const swap = (ref: PanelRef) => (ref === from ? to : ref)
  return {
    columns: layout.columns.map((column) => ({ ...column, refs: column.refs.map(swap) })),
    floating: layout.floating.map((item) => ({ ...item, ref: swap(item.ref) })),
    minimised: layout.minimised.map((item) => ({ ...item, ref: swap(item.ref) })),
    maximised: layout.maximised === from ? to : layout.maximised,
  }
}

export function close(layout: Layout, ref: PanelRef): Layout {
  return withoutShelf(detach(layout, ref).layout, ref)
}

export function minimise(layout: Layout, ref: PanelRef): Layout {
  if (placeOf(layout, ref) === 'min') return layout
  const { layout: next, was } = detach(layout, ref)
  if (!was) return layout
  return { ...next, minimised: [...next.minimised, { ref, was }] }
}

/** Back from the shelf to where it was: its column (stacked again if it was), or its float. */
export function restore(layout: Layout, ref: PanelRef): Layout {
  const item = layout.minimised.find((entry) => entry.ref === ref)
  if (!item) return layout
  const next = withoutShelf(layout, ref)
  const was = item.was
  if (was.kind === 'float') return { ...next, floating: [...next.floating, { ref, box: was.box }] }
  const column = next.columns[was.column]
  if (was.stacked && column && column.refs.length === 1)
    return {
      ...next,
      columns: next.columns.map((entry, i) =>
        i === was.column ? { ...entry, refs: [...entry.refs, ref], split: 0.5 } : entry,
      ),
    }
  const at = Math.min(was.column, next.columns.length)
  const columns = [...next.columns]
  columns.splice(at, 0, { refs: [ref], width: was.width, split: 0.5 })
  return { ...next, columns }
}

/** Where the next floating panel starts: cascaded 32 px from the last one. */
export function nextFloatBox(layout: Layout, viewport: { w: number; h: number }): Box {
  const last = layout.floating.at(-1)?.box
  const w = Math.min(FLOAT_DEFAULT.w, viewport.w - RAIL - 2 * GUTTER)
  const h = Math.min(FLOAT_DEFAULT.h, viewport.h - 2 * GUTTER)
  const start = { x: RAIL + 48, y: 48 }
  const x = last ? last.x + 32 : start.x
  const y = last ? last.y + 32 : start.y
  return keepInside({ x, y, w, h }, viewport)
}

/** A floating box can't leave the window by more than its header minus 48 px. */
export function keepInside(box: Box, viewport: { w: number; h: number }): Box {
  const w = Math.max(FLOAT_MIN.w, Math.min(box.w, viewport.w))
  const h = Math.max(FLOAT_MIN.h, Math.min(box.h, viewport.h))
  const x = Math.min(Math.max(box.x, KEEP_VISIBLE - w), viewport.w - KEEP_VISIBLE)
  const y = Math.min(Math.max(box.y, 0), viewport.h - HEADER)
  return { x, y, w, h }
}

export function float(layout: Layout, ref: PanelRef, box: Box): Layout {
  const next = withoutShelf(detach(layout, ref).layout, ref)
  return { ...next, floating: [...next.floating, { ref, box }] }
}

export function moveFloat(layout: Layout, ref: PanelRef, box: Box): Layout {
  return {
    ...layout,
    floating: layout.floating.map((item) => (item.ref === ref ? { ...item, box } : item)),
  }
}

/** A floating panel comes to the front when focused. */
export function bringToFront(layout: Layout, ref: PanelRef): Layout {
  const item = layout.floating.find((entry) => entry.ref === ref)
  if (!item || layout.floating.at(-1)?.ref === ref) return layout
  return { ...layout, floating: [...layout.floating.filter((entry) => entry !== item), item] }
}

/** Docks as the rightmost column; `fresh` is its width if it wasn't docked. */
export function dockRight(layout: Layout, ref: PanelRef, fresh = COLUMN_DEFAULT): Layout {
  const { layout: next, was } = detach(withoutShelf(layout, ref), ref)
  const width = was?.kind === 'dock' ? was.width : fresh
  return { ...next, columns: [...next.columns, { refs: [ref], width, split: 0.5 }] }
}

/** Docks as a new column to the left of `target`'s column. */
export function dockBeside(
  layout: Layout,
  ref: PanelRef,
  target: PanelRef,
  width = COLUMN_DEFAULT,
): Layout {
  if (ref === target) return layout
  const { layout: next } = detach(withoutShelf(layout, ref), ref)
  const at = next.columns.findIndex((column) => column.refs.includes(target))
  if (at < 0) return dockRight(layout, ref, width)
  const columns = [...next.columns]
  columns.splice(at, 0, { refs: [ref], width, split: 0.5 })
  return { ...next, columns }
}

/** Whether `ref` can be stacked below `target`: a docked column holding only `target`. */
export function canStackBelow(layout: Layout, ref: PanelRef, target: PanelRef): boolean {
  if (ref === target) return false
  const column = layout.columns.find((entry) => entry.refs.includes(target))
  return !!column && (column.refs.length === 1 || column.refs.includes(ref))
}

/** Splits `target`'s column 50/50 with `ref` below it. */
export function stackBelow(layout: Layout, ref: PanelRef, target: PanelRef): Layout {
  if (!canStackBelow(layout, ref, target)) return layout
  const { layout: next } = detach(withoutShelf(layout, ref), ref)
  return {
    ...next,
    columns: next.columns.map((column) =>
      column.refs.includes(target) ? { ...column, refs: [target, ref], split: 0.5 } : column,
    ),
  }
}

export function maximise(layout: Layout, ref: PanelRef | null): Layout {
  if (ref && placeOf(layout, ref) === 'min') return { ...restore(layout, ref), maximised: ref }
  return { ...layout, maximised: ref }
}

/** A docked column's new width, kept within the limits; within 16 px of 480 it snaps to 480. */
export function resizeColumn(
  layout: Layout,
  index: number,
  width: number,
  viewport: number,
): Layout {
  const others = layout.columns.reduce(
    (sum, column, i) => (i === index ? sum : sum + column.width + GUTTER),
    0,
  )
  const room = viewport - RAIL - PAGE_MIN - others - 2 * GUTTER
  const snapped = Math.abs(width - COLUMN_DEFAULT) <= 16 ? COLUMN_DEFAULT : width
  const clamped = Math.round(
    Math.max(COLUMN_MIN, Math.min(snapped, columnMax(viewport), Math.max(COLUMN_MIN, room))),
  )
  return {
    ...layout,
    columns: layout.columns.map((column, i) =>
      i === index ? { ...column, width: clamped } : column,
    ),
  }
}

export function setSplit(layout: Layout, index: number, split: number, height: number): Layout {
  const least = Math.min(0.5, STACK_MIN / Math.max(height, 1))
  const value = Math.max(least, Math.min(1 - least, split))
  return {
    ...layout,
    columns: layout.columns.map((column, i) =>
      i === index ? { ...column, split: value } : column,
    ),
  }
}

/**
 * Makes the dock fit beside a page of at least 480 px: while it doesn't, the least recently
 * focused docked panel (never `keep`) goes to the shelf. Answers which went, for the snackbar's
 * Undo. A column wider than the room left is narrowed first, down to 400 px.
 */
export function fit(
  layout: Layout,
  viewport: number,
  lastFocus: (ref: PanelRef) => number,
  keep: PanelRef | null,
): { layout: Layout; minimised: PanelRef[] } {
  let next = layout
  const gone: PanelRef[] = []
  const room = () => viewport - RAIL - PAGE_MIN
  for (let guard = 0; guard < 32 && dockWidth(next) > room(); guard++) {
    // Narrow the widest column first, if it is above the default.
    const widest = next.columns.reduce(
      (best, column, i) => (column.width > (next.columns[best]?.width ?? 0) ? i : best),
      0,
    )
    const column = next.columns[widest]
    if (column && column.width > COLUMN_DEFAULT) {
      const excess = dockWidth(next) - room()
      next = {
        ...next,
        columns: next.columns.map((entry, i) =>
          i === widest
            ? { ...entry, width: Math.max(COLUMN_DEFAULT, entry.width - excess) }
            : entry,
        ),
      }
      continue
    }
    const candidates = next.columns.flatMap((entry) => entry.refs).filter((ref) => ref !== keep)
    if (candidates.length === 0) {
      // Only the new panel is left and still too wide: narrow it to the room there is.
      next = {
        ...next,
        columns: next.columns.map((entry) => ({
          ...entry,
          width: Math.max(COLUMN_MIN, room() - 2 * GUTTER),
        })),
      }
      break
    }
    const oldest = candidates.reduce((a, b) => (lastFocus(a) <= lastFocus(b) ? a : b))
    next = minimise(next, oldest)
    gone.push(oldest)
  }
  return { layout: next, minimised: gone }
}

/** Keeps only the panels in `refs` (the address), adding the ones missing with automatic placement. */
export function reconcile(
  layout: Layout,
  refs: PanelRef[],
  openAs?: (ref: PanelRef, layout: Layout) => OpenAs,
): Layout {
  const wanted = new Set(refs)
  let next = layout
  for (const ref of refsOf(layout)) if (!wanted.has(ref)) next = close(next, ref)
  for (const ref of refs) if (!placeOf(next, ref)) next = openRef(next, ref, openAs?.(ref, next))
  return next
}
