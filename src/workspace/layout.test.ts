import { describe, expect, it } from 'vitest'
import type { PanelRef } from '../activities/refs'
import { columnBoxes, placePanels, zoneAt } from './geometry'
import * as L from './layout'

const [a, b, c] = ['cm:1', 'cm:2', 'cm:3'] as PanelRef[]
const viewport = { w: 1920, h: 1000 }
const docked = (...refs: PanelRef[]) =>
  refs.reduce((layout, ref) => L.openRef(layout, ref), L.emptyLayout)
const columns = (layout: L.Layout) => layout.columns.map((column) => column.refs)

describe('the dock', () => {
  it('opens panels as columns from the right, and takes their width off the page', () => {
    const layout = docked(a, b)
    expect(columns(layout)).toEqual([[a], [b]])
    expect(L.dockWidth(layout)).toBe(2 * L.COLUMN_DEFAULT + 3 * L.GUTTER)
    expect(L.dockWidth(L.emptyLayout)).toBe(0)
    const [first, second] = columnBoxes(layout, viewport)
    expect(second.x + second.w).toBe(viewport.w - L.GUTTER)
    expect(second.x - (first.x + first.w)).toBe(L.GUTTER)
  })

  it('leaves an open panel where it is', () => {
    const layout = docked(a, b)
    expect(L.openRef(layout, a)).toBe(layout)
  })

  it('minimises to the shelf and restores into the same column', () => {
    const wide = L.resizeColumn(docked(a, b), 0, 560, viewport.w)
    const away = L.minimise(wide, a)
    expect(columns(away)).toEqual([[b]])
    expect(L.placeOf(away, a)).toBe('min')
    expect(L.restore(away, a)).toEqual(wide)
  })

  it('restores a stacked panel under the one it was below', () => {
    const stacked = L.stackBelow(docked(a, b), b, a)
    expect(columns(stacked)).toEqual([[a, b]])
    expect(columns(L.restore(L.minimise(stacked, b), b))).toEqual([[a, b]])
  })

  it('stacks two at most', () => {
    const stacked = L.stackBelow(docked(a, b, c), b, a)
    expect(L.canStackBelow(stacked, c, a)).toBe(false)
    expect(L.stackBelow(stacked, c, a)).toBe(stacked)
    expect(L.canStackBelow(stacked, a, a)).toBe(false)
  })

  it('docks beside another panel, on its left', () => {
    expect(columns(L.dockBeside(docked(a, b, c), c, a))).toEqual([[c], [a], [b]])
    expect(columns(L.dockBeside(docked(a), b, a))).toEqual([[b], [a]])
  })

  it('forgets a closed panel, maximised or on the shelf', () => {
    expect(L.close(L.maximise(docked(a), a), a)).toEqual(L.emptyLayout)
    expect(L.close(L.minimise(docked(a), a), a)).toEqual(L.emptyLayout)
  })

  it('renames a panel in place, or closes it when the other is open already', () => {
    expect(columns(L.rename(docked(a, b), a, c))).toEqual([[c], [b]])
    expect(columns(L.rename(docked(a, b), a, b))).toEqual([[b]])
  })
})

describe('widths', () => {
  it('snaps to the default width and keeps to the limits', () => {
    const width = (asked: number) => L.resizeColumn(docked(a), 0, asked, 1440).columns[0].width
    expect(width(490)).toBe(L.COLUMN_DEFAULT)
    expect(width(100)).toBe(L.COLUMN_MIN)
    // 1440 wide: the page keeps 480 beside the rail and the gutters, less than 60% of the window.
    expect(width(2000)).toBe(1440 - L.RAIL - L.PAGE_MIN - 2 * L.GUTTER)
    expect(L.resizeColumn(docked(a), 0, 2000, 2560).columns[0].width).toBe(1536)
  })

  it('makes room by narrowing first, then by the panel used longest ago', () => {
    const used = new Map([
      [a, 1],
      [b, 2],
      [c, 3],
    ])
    const lastFocus = (ref: PanelRef) => used.get(ref) ?? 0
    const wide = L.resizeColumn(docked(a), 0, 900, 1920)
    const narrowed = L.fit(L.openRef(wide, b), 1920, lastFocus, b)
    expect(narrowed.minimised).toEqual([])
    expect(narrowed.layout.columns.map((column) => column.width)).toEqual([
      1920 - L.RAIL - L.PAGE_MIN - 3 * L.GUTTER - 480,
      480,
    ])

    const full = L.fit(docked(a, b, c), 1440, lastFocus, c)
    expect(full.minimised).toEqual([a, b])
    expect(columns(full.layout)).toEqual([[c]])
    expect(L.dockWidth(full.layout)).toBeLessThanOrEqual(1440 - L.RAIL - L.PAGE_MIN)
  })

  it('narrows the only panel left when even it does not fit', () => {
    const { layout, minimised } = L.fit(docked(a), 1024, () => 0, a)
    expect(minimised).toEqual([])
    expect(layout.columns[0].width).toBe(1024 - L.RAIL - L.PAGE_MIN - 2 * L.GUTTER)
  })
})

describe('the address and the panels', () => {
  it('keeps what is still open where it is, closes the rest, opens what is new', () => {
    const layout = L.stackBelow(docked(a, b), b, a)
    const next = L.reconcile(layout, [b, c])
    expect(columns(next)).toEqual([[b], [c]])
    expect(L.reconcile(layout, [a, b])).toEqual(layout)
  })
})

describe('dragging a panel by its header', () => {
  const layout = docked(a, b)
  const [left] = columnBoxes(layout, viewport)
  const zone = (x: number, y: number, from = layout, dragged = c) =>
    zoneAt(from, viewport, dragged, x, y)

  it('reads the zone under the pointer', () => {
    expect(zone(500, 10)).toEqual({ action: 'max' })
    expect(zone(left.x - L.GUTTER - 10, 400)).toEqual({ action: 'dockRight' })
    expect(zone(left.x + 40, 300)).toEqual({ action: 'beside', target: a })
    expect(zone(left.x + 40, 800)).toEqual({ action: 'stack', target: a })
    expect(zone(left.x + left.w - 40, 300)).toEqual({ action: 'float' })
    expect(zone(400, 400)).toEqual({ action: 'float' })
  })

  it('never offers the panel to itself, nor a third place in a stack', () => {
    expect(zone(left.x + 40, 800, layout, a)).toEqual({ action: 'float' })
    const stacked = L.stackBelow(layout, b, a)
    const [column] = columnBoxes(stacked, viewport)
    expect(zone(column.x + 40, 480, stacked)).toEqual({ action: 'beside', target: a })
  })
})

describe('where panels are drawn', () => {
  it('splits a stacked column around the divider', () => {
    const [top, bottom] = placePanels(L.stackBelow(docked(a, b), b, a), viewport)
    expect(top.box.h + bottom.box.h).toBe(viewport.h - 2 * L.GUTTER - 12)
    expect(bottom.box.y).toBe(top.box.y + top.box.h + 12)
    expect(bottom.lower).toBe(true)
  })

  it('puts floating panels above the dock, the last one in front, a maximised one beneath them', () => {
    const box = { x: 200, y: 100, w: 560, h: 640 }
    const layout = L.maximise(L.float(L.float(docked(a, b, c), b, box), c, box), a)
    const placed = new Map(placePanels(layout, viewport).map((panel) => [panel.ref, panel]))
    expect(placed.get(c)?.z).toBeGreaterThan(placed.get(b)?.z ?? 0)
    expect(placed.get(a)).toMatchObject({ mode: 'max', box: { x: L.RAIL, y: L.GUTTER } })
    expect(L.bringToFront(layout, b).floating.map((item) => item.ref)).toEqual([c, b])
  })

  it('keeps a floating panel’s header reachable', () => {
    const box = L.keepInside({ x: 5000, y: 5000, w: 100, h: 100 }, viewport)
    expect(box).toEqual({ x: viewport.w - 48, y: viewport.h - 56, ...L.FLOAT_MIN })
    expect(L.keepInside({ x: -5000, y: -50, w: 560, h: 640 }, viewport)).toMatchObject({
      x: 48 - 560,
      y: 0,
    })
  })
})
