import type { PanelRef } from '../activities/refs'
import { dockWidth, GUTTER, RAIL, type Box, type Layout } from './layout'

/** The space between two stacked panels (the divider's hit area). */
export const DIVIDER = 12

export interface PlacedPanel {
  ref: PanelRef
  box: Box
  mode: 'dock' | 'float' | 'max'
  column: number | null
  /** The second of a stacked column. */
  lower: boolean
  z: number
}

/** The page area's right edge: where the dock starts. */
export const pageRight = (layout: Layout, viewport: { w: number }) => viewport.w - dockWidth(layout)

/** Each docked column's rectangle, left to right. */
export function columnBoxes(layout: Layout, viewport: { w: number; h: number }): Box[] {
  let x = pageRight(layout, viewport) + GUTTER
  return layout.columns.map((column) => {
    const box = { x, y: GUTTER, w: column.width, h: viewport.h - 2 * GUTTER }
    x += column.width + GUTTER
    return box
  })
}

/** The rectangle a maximised panel fills: the page area and the dock (the rail stays). */
export const maximisedBox = (viewport: { w: number; h: number }): Box => ({
  x: RAIL,
  y: GUTTER,
  w: viewport.w - RAIL - GUTTER,
  h: viewport.h - 2 * GUTTER,
})

/** Every visible panel with its rectangle and stacking order (minimised ones aren't). */
export function placePanels(layout: Layout, viewport: { w: number; h: number }): PlacedPanel[] {
  const boxes = columnBoxes(layout, viewport)
  const placed: PlacedPanel[] = []
  layout.columns.forEach((column, index) => {
    const box = boxes[index]
    if (column.refs.length === 1) {
      placed.push({ ref: column.refs[0], box, mode: 'dock', column: index, lower: false, z: 25 })
      return
    }
    const top = Math.round((box.h - DIVIDER) * column.split)
    placed.push({
      ref: column.refs[0],
      box: { ...box, h: top },
      mode: 'dock',
      column: index,
      lower: false,
      z: 25,
    })
    placed.push({
      ref: column.refs[1],
      box: { ...box, y: box.y + top + DIVIDER, h: box.h - top - DIVIDER },
      mode: 'dock',
      column: index,
      lower: true,
      z: 25,
    })
  })
  layout.floating.forEach((item, index) =>
    placed.push({
      ref: item.ref,
      box: item.box,
      mode: 'float',
      column: null,
      lower: false,
      z: 30 + index,
    }),
  )
  if (layout.maximised) {
    const at = placed.findIndex((item) => item.ref === layout.maximised)
    if (at >= 0) placed[at] = { ...placed[at], box: maximisedBox(viewport), mode: 'max', z: 29 }
  }
  return placed
}

export type Zone =
  | { action: 'dockRight'; preview: Box }
  | { action: 'beside'; target: PanelRef; preview: Box }
  | { action: 'stack'; target: PanelRef; preview: Box }
  | { action: 'max'; preview: Box }
  | { action: 'float' }

const inside = (box: Box, x: number, y: number) =>
  x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h

/**
 * Where a panel dragged by its header would land with the pointer at (x, y) (`courses-ux/03`
 * §3.3): the top 24 px of the window maximises, the right 64 px of the page area docks it as the
 * rightmost column, the left half of another docked panel docks it beside (left of) that one,
 * the lower half stacks it below; anywhere else it floats.
 */
export function zoneAt(
  layout: Layout,
  viewport: { w: number; h: number },
  dragged: PanelRef,
  x: number,
  y: number,
): Zone {
  if (y <= 24) return { action: 'max', preview: maximisedBox(viewport) }
  const right = pageRight(layout, viewport)
  if (x >= right - 64 && x <= right) {
    const width = 480
    return {
      action: 'dockRight',
      preview: {
        x: Math.max(RAIL, right - width - GUTTER),
        y: GUTTER,
        w: width,
        h: viewport.h - 2 * GUTTER,
      },
    }
  }
  for (const panel of placePanels(layout, viewport)) {
    if (panel.mode !== 'dock' || panel.ref === dragged || !inside(panel.box, x, y)) continue
    const column = layout.columns[panel.column ?? -1]
    const box = panel.box
    if (y > box.y + box.h / 2 && column && column.refs.length === 1)
      return {
        action: 'stack',
        target: panel.ref,
        preview: { x: box.x, y: box.y + box.h / 2, w: box.w, h: box.h / 2 },
      }
    if (x < box.x + box.w / 2)
      return {
        action: 'beside',
        target: panel.ref,
        preview: { x: box.x, y: box.y, w: box.w / 2, h: box.h },
      }
  }
  return { action: 'float' }
}
