import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { cachedPanelInfo } from '../activities/info'
import { isSending } from '../activities/assign/send'
import { isRef, parseRef, type PanelRef } from '../activities/refs'
import { canonicalRef } from '../messages/identity'
import { useAuth } from '../auth'
import { Button } from '../components/Button'
import { Modal, ModalActions } from '../components/Modal'
import { useSnackbar } from '../components/snackbarContext'
import { useWindowClass } from '../design/media'
import {
  PageAreaContext,
  panelTitleId,
  OpenPanelContext,
  WorkspaceContext,
  type Exit,
  type Origin,
  type WindowClass,
  type WorkspaceApi,
} from './context'
import { rowSelector, sourceOf } from './flight'
import { placePanels, type Zone } from './geometry'
import * as L from './layout'
import { kindOf, loadMemory, saveMemory, type KindMemory, type PanelMemory } from './memory'
import { holdPlace } from './pagePlace'
import { useViewport } from './viewport'

const sameBox = (a: L.Box | null, b: L.Box | null) =>
  a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)

/**
 * Where a new panel of a kind goes (#177): floating where the last one floated (32 px on, if
 * another floating panel is there), or docked at the width the student gave the last one.
 */
function openAsFor(
  memory: KindMemory | undefined,
  layout: L.Layout,
  viewport: { w: number; h: number },
  expanded: boolean,
): L.OpenAs {
  if (expanded && memory?.mode === 'float') {
    let box = memory.box ? L.keepInside(memory.box, viewport) : L.nextFloatBox(layout, viewport)
    for (
      let guard = 0;
      guard < 8 && layout.floating.some((item) => item.box.x === box.x && item.box.y === box.y);
      guard++
    )
      box = L.keepInside({ ...box, x: box.x + 32, y: box.y + 32 }, viewport)
    return { mode: 'float', box }
  }
  return { mode: 'dock', width: widthFor(memory, viewport) }
}

/** A remembered docked width, within what this window allows. */
const widthFor = (memory: KindMemory | undefined, viewport: { w: number }) =>
  memory?.width
    ? Math.max(L.COLUMN_MIN, Math.min(memory.width, L.columnMax(viewport.w)))
    : L.COLUMN_DEFAULT

const onScreen = (row: Element) => {
  const rect = row.getBoundingClientRect()
  return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0
}

/**
 * Where a closing panel goes: into what it was opened from, if that is on screen now, else into
 * another row that names it (on the phone, the one on the topmost screen).
 */
function wayBack(ref: PanelRef, opener: Element | undefined, stacked: boolean): Exit | null {
  const rows = [...document.querySelectorAll(rowSelector(ref))].filter(onScreen)
  const row = opener?.isConnected && onScreen(opener) ? opener : rows.at(stacked ? -1 : 0)
  return row ? { to: 'row', row, source: sourceOf(row, cachedPanelInfo(ref)?.title) } : null
}

/**
 * Focus goes back to what opened a panel, or to the page. The page may have laid itself out again
 * meanwhile (narrower beside the dock): then the row that names this panel stands in for the one
 * that opened it (#103).
 */
function focusOpener(ref: PanelRef, opener: Element | undefined) {
  window.requestAnimationFrame(() => {
    const row = opener?.isConnected ? opener : document.querySelector(`#main ${rowSelector(ref)}`)
    // A row that isn't a button itself (the student's own deadline) has the one that opens it.
    const target = row?.matches('a, button')
      ? row
      : (row?.querySelector<HTMLElement>('a, button') ?? row)
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
    else document.getElementById('main')?.focus({ preventScroll: true })
  })
}

/** The `open` parameter: the open panels, in order. */
function refsFromSearch(search: string): PanelRef[] {
  const value = new URLSearchParams(search).get('open') ?? ''
  return [...new Set(value.split(',').filter(isRef))].slice(0, 12)
}

const sameSet = (a: PanelRef[], b: PanelRef[]) =>
  a.length === b.length && a.every((ref) => b.includes(ref))

/** The arrangement is kept for the tab (sessionStorage), per account. */
const storageKey = (userId: string | undefined) => `campuspulse.workspace.${userId ?? 'none'}`

function loadLayout(userId: string | undefined): L.Layout | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey(userId)) ?? 'null')
    if (
      value &&
      typeof value === 'object' &&
      'columns' in value &&
      'floating' in value &&
      'minimised' in value &&
      Array.isArray(value.columns) &&
      Array.isArray(value.floating) &&
      Array.isArray(value.minimised)
    )
      return value as L.Layout
  } catch {
    // unreadable: start from the address alone
  }
  return null
}

function saveLayout(userId: string | undefined, layout: L.Layout) {
  try {
    sessionStorage.setItem(storageKey(userId), JSON.stringify(layout))
  } catch {
    // storage blocked: the arrangement lasts for this page load
  }
}

/**
 * Holds the workspace for the app's frame (`courses-ux/03` §3.1, §3.7): which panels are open
 * (the address's `?open=`, so a reload or a copied link reopens them) and how they are arranged
 * (this tab's sessionStorage). On wider windows opening a panel replaces the address (Back still
 * means the previous page); on the phone each opened screen is a history entry, so Back closes
 * it. Moving to another page keeps the panels.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const userId = user?.id
  const { compact, expanded } = useWindowClass()
  const windowClass: WindowClass = compact ? 'compact' : expanded ? 'expanded' : 'medium'
  const viewport = useViewport()
  const location = useLocation()
  const navigate = useNavigate()
  const navigation = useNavigationType()
  const snack = useSnackbar()

  // How the student last arranged each kind of panel (#177), for the account signed in.
  const memory = useRef<{ userId: string | undefined; value: PanelMemory } | null>(null)
  const memoryNow = () => {
    const held = memory.current
    if (held && held.userId === userId) return held.value
    const value = loadMemory(userId)
    memory.current = { userId, value }
    return value
  }
  const rememberOf = (ref: PanelRef) => {
    const kind = kindOf(ref)
    return kind ? memoryNow()[kind] : undefined
  }
  const remember = (ref: PanelRef, patch: KindMemory) => {
    const kind = kindOf(ref)
    if (!kind || windowClass !== 'expanded') return
    const all = memoryNow()
    const value = { ...all, [kind]: { ...all[kind], ...patch } }
    memory.current = { userId, value }
    saveMemory(userId, value)
  }
  const openAs = (ref: PanelRef, at: L.Layout) =>
    openAsFor(rememberOf(ref), at, viewport, windowClass === 'expanded')

  const openAsRef = useRef(openAs)
  useEffect(() => {
    openAsRef.current = openAs
  })
  const [layout, setLayoutState] = useState<L.Layout>(() => {
    const refs = refsFromSearch(window.location.search)
    const saved = loadLayout(userId)
    return L.reconcile(saved ?? L.emptyLayout, refs, openAs)
  })
  const current = useRef(layout)
  /** `about`: the panel it is for, whose row keeps its place on screen if the dock changes size. */
  const setLayout = useCallback(
    (next: L.Layout, about: PanelRef | null = null, glide = true) => {
      if (windowClass === 'expanded' && L.dockWidth(next) !== L.dockWidth(current.current))
        holdPlace(about && rowSelector(about), glide)
      current.current = next
      setLayoutState(next)
      saveLayout(userId, next)
    },
    [userId, windowClass],
  )

  const focusTimes = useRef(new Map<PanelRef, number>())
  const lastFocus = useCallback((ref: PanelRef) => focusTimes.current.get(ref) ?? 0, [])
  const origins = useRef(new Map<PanelRef, Origin>())
  const openers = useRef(new Map<PanelRef, HTMLElement>())
  const exits = useRef(new Map<PanelRef, Exit | null>())
  const [flashes, setFlashes] = useState<Record<string, number>>({})
  const [announcement, setAnnouncement] = useState('')
  const [snap, setSnap] = useState<L.Box | null>(null)
  // Opening in a slot (the inbox's) reuses the panel the slot opened last (#175): the panel each
  // slot opened last, and per panel the frame it is shown in and the panels it replaced (Back).
  const slots = useRef(new Map<string, PanelRef>())
  const [swaps, setSwaps] = useState<Record<string, { frame: string; back: PanelRef[] }>>({})
  const pendingSearch = useRef<string | null>(null)
  const lastPath = useRef(location.pathname)

  /** Writes the open panels into the address, keeping its other parameters. */
  const writeUrl = useCallback(
    (refs: PanelRef[], push = false, state?: unknown) => {
      const params = new URLSearchParams(window.location.search)
      if (refs.length > 0) params.set('open', refs.join(','))
      else params.delete('open')
      const query = params.toString()
      const search = query ? `?${query}` : ''
      pendingSearch.current = search
      navigate(
        { pathname: window.location.pathname, search, hash: window.location.hash },
        { replace: !push, state },
      )
    },
    [navigate],
  )

  /**
   * A link asked for a page (it drops `open`), from a panel or from beside one: the page is what shows.
   * Beside it the panels stay. Over it they would hide it, and the student would see nothing happen: a
   * phone's screens go (Back returns to them), a middle-sized window's sheet waits on the shelf.
   */
  const showPage = useCallback(
    (refs: PanelRef[]) => {
      if (windowClass === 'expanded') return writeUrl(refs)
      for (const ref of refs) {
        if (windowClass === 'medium') exits.current.set(ref, { to: 'shelf' })
        else {
          exits.current.delete(ref)
          openers.current.delete(ref)
        }
      }
      if (windowClass === 'medium') {
        setLayout(refs.reduce(L.minimise, current.current))
        writeUrl(refs)
      } else setLayout(refs.reduce(L.close, current.current))
      window.requestAnimationFrame(() =>
        document.getElementById('main')?.focus({ preventScroll: true }),
      )
    },
    [setLayout, windowClass, writeUrl],
  )

  // The address changed: Back or Forward (a phone screen closing), a link elsewhere in the app, or a
  // copied link.
  useEffect(() => {
    const urlRefs = refsFromSearch(location.search)
    const refs = L.refsOf(current.current)
    const pathChanged = location.pathname !== lastPath.current
    lastPath.current = location.pathname
    // Another page was asked for: a maximised panel would hide it, so it goes back to its place.
    if (pathChanged && current.current.maximised) setLayout(L.maximise(current.current, null))
    if (pendingSearch.current === location.search) {
      pendingSearch.current = null
      return
    }
    if (sameSet(urlRefs, refs)) return
    if ((pathChanged || navigation !== 'POP') && urlRefs.length === 0) return showPage(refs)
    // The system's Back closes a phone screen: into its row, like the arrow's.
    for (const ref of refs) {
      if (urlRefs.includes(ref)) continue
      const opener = openers.current.get(ref)
      exits.current.set(ref, wayBack(ref, opener, true))
      openers.current.delete(ref)
      focusOpener(ref, opener)
    }
    setLayout(L.reconcile(current.current, urlRefs, openAsRef.current))
  }, [location, navigation, setLayout, showPage])

  const touch = useCallback((ref: PanelRef) => {
    focusTimes.current.set(ref, performance.now())
    if (L.placeOf(current.current, ref) === 'float') {
      const next = L.bringToFront(current.current, ref)
      if (next !== current.current) {
        current.current = next
        setLayoutState(next)
      }
    }
  }, [])

  const focusTitle = useCallback((ref: PanelRef) => {
    // After the panel has rendered (and its frame has mounted, if it just opened).
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() =>
        document.getElementById(panelTitleId(ref))?.focus({ preventScroll: true }),
      ),
    )
  }, [])

  const flash = useCallback((ref: PanelRef) => {
    setFlashes((all) => ({ ...all, [ref]: (all[ref] ?? 0) + 1 }))
  }, [])

  /** Makes room for a new docked panel; `opened` never gives way. Answers the panels minimised. */
  const fitNow = useCallback(
    (layout: L.Layout, opened: PanelRef | null) =>
      windowClass === 'expanded'
        ? L.fit(layout, viewport.w, lastFocus, opened)
        : { layout, minimised: [] as PanelRef[] },
    [lastFocus, viewport.w, windowClass],
  )

  /** The layout a drop of `ref` in `zone` makes: the drop and its preview both come from here,
   * so the preview shows exactly where the panel lands (#173). */
  const afterDrop = (layout: L.Layout, ref: PanelRef, zone: Zone): L.Layout => {
    switch (zone.action) {
      case 'max':
        return L.maximise(layout, ref)
      case 'dockRight':
        return fitNow(L.dockRight(layout, ref, widthFor(rememberOf(ref), viewport)), ref).layout
      case 'beside':
        return fitNow(
          L.dockBeside(layout, ref, zone.target, widthFor(rememberOf(ref), viewport)),
          ref,
        ).layout
      case 'stack':
        return L.stackBelow(layout, ref, zone.target)
      case 'float':
        return layout
    }
  }

  const titleOf = (ref: PanelRef) => cachedPanelInfo(ref)?.title ?? t('panel.untitled')

  const focus = useCallback(
    (ref: PanelRef) => {
      let next = current.current
      const shelved = L.placeOf(next, ref) === 'min'
      if (shelved) {
        // It grows back out of its shelf chip.
        const chip = document.querySelector(`[data-shelf-chip="${CSS.escape(ref)}"]`)?.parentElement
        if (chip)
          origins.current.set(ref, {
            source: sourceOf(chip, cachedPanelInfo(ref)?.title),
            at: performance.now(),
          })
        exits.current.delete(ref)
        const fitted = fitNow(L.restore(next, ref), ref)
        for (const gone of fitted.minimised) exits.current.set(gone, { to: 'shelf' })
        next = fitted.layout
      }
      next = L.bringToFront(next, ref)
      focusTimes.current.set(ref, performance.now())
      if (next !== current.current) setLayout(next, ref)
      // Which one it is: said by its coming out of the shelf, else by a flash of its header.
      if (!shelved) flash(ref)
      focusTitle(ref)
    },
    [fitNow, flash, focusTitle, setLayout],
  )

  /** Snackbar Undo after a panel gave way: it comes back and another gives way, or the new one floats. */
  const undoMinimise = (gone: PanelRef, opened: PanelRef) => {
    let next = L.restore(current.current, gone)
    focusTimes.current.set(gone, performance.now())
    const keepBoth = (ref: PanelRef) => (ref === opened ? Number.MAX_VALUE : lastFocus(ref))
    const fitted = windowClass === 'expanded' ? L.fit(next, viewport.w, keepBoth, gone) : null
    if (fitted && fitted.minimised.includes(opened)) {
      next = L.restore(fitted.layout, opened)
      next = L.float(next, opened, L.nextFloatBox(next, viewport))
    } else if (fitted) next = fitted.layout
    setLayout(next)
  }

  /** Shows `to` in `from`'s panel, where it is; `back` is what that panel's Back returns to. */
  const swap = (from: PanelRef, to: PanelRef, back: PanelRef[]) => {
    let next = L.rename(current.current, from, to)
    // Minimised meanwhile: it comes back, showing the new one.
    if (L.placeOf(next, to) === 'min') next = fitNow(L.restore(next, to), to).layout
    moveTracking(from, to)
    focusTimes.current.set(to, performance.now())
    setSwaps((all) => {
      const { [from]: was, ...rest } = all
      return { ...rest, [to]: { frame: was?.frame ?? from, back } }
    })
    for (const [slot, ref] of slots.current) if (ref === from) slots.current.set(slot, to)
    setLayout(next)
    writeUrl(L.refsOf(next))
    flash(to)
    focusTitle(to)
  }

  /** The per-panel bookkeeping follows a panel to its new ref. */
  const moveTracking = (from: PanelRef, to: PanelRef) => {
    for (const map of [focusTimes.current, origins.current, openers.current] as Map<
      PanelRef,
      unknown
    >[]) {
      if (map.has(from) && !map.has(to)) map.set(to, map.get(from))
      map.delete(from)
    }
  }

  const open = (asked: PanelRef, from?: HTMLElement | null, options?: { slot?: string }) => {
    // One panel per thing: a private conversation opens as its person (#101).
    const ref = canonicalRef(asked)
    const before = current.current
    const place = L.placeOf(before, ref)
    // In a slot: the panel it opened last shows this one instead, if it is still open and isn't
    // sending anything (its Back returns), rather than a new panel pushing another to the shelf.
    const slot = options?.slot
    const previous = slot ? slots.current.get(slot) : undefined
    if (slot) slots.current.set(slot, ref)
    const busy = (panel: PanelRef) => {
      const parsed = parseRef(panel)
      return parsed?.kind === 'cm' && isSending(parsed.cmid)
    }
    if (
      previous &&
      previous !== ref &&
      !place &&
      L.placeOf(before, previous) &&
      !busy(previous) &&
      windowClass !== 'compact'
    ) {
      swap(previous, ref, [...(swaps[previous]?.back ?? []), previous])
      return
    }
    if (place && place !== 'min' && windowClass !== 'compact') {
      focus(ref)
      return
    }
    focusTimes.current.set(ref, performance.now())
    exits.current.delete(ref)
    if (from) {
      const title = cachedPanelInfo(ref)?.title
      origins.current.set(ref, { source: sourceOf(from, title), at: performance.now() })
      openers.current.set(ref, from)
    }
    const { layout: next, minimised } = fitNow(L.openRef(before, ref, openAs(ref, before)), ref)
    for (const gone of minimised) exits.current.set(gone, { to: 'shelf' })
    setLayout(next, ref)
    if (!place) writeUrl(L.refsOf(next), windowClass === 'compact', { panel: ref })
    if (place === 'min') flash(ref)
    focusTitle(ref)
    const gone = minimised[0]
    if (gone)
      snack(t('panel.gaveWay', { title: titleOf(gone) }), {
        label: t('panel.undo'),
        onClick: () => undoMinimise(gone, ref),
      })
  }

  /** Something is on its way to Campus Virtual from this panel: closing asks first. */
  const [asking, setAsking] = useState<PanelRef | null>(null)
  const close = (ref: PanelRef) => {
    const parsed = parseRef(ref)
    if (parsed?.kind === 'cm' && isSending(parsed.cmid)) {
      setAsking(ref)
      return
    }
    closeNow(ref)
  }

  const closeNow = (ref: PanelRef) => {
    // Measured now, while the row is where the student sees it: the panel flies back there.
    exits.current.set(ref, wayBack(ref, openers.current.get(ref), windowClass === 'compact'))
    origins.current.delete(ref)
    setSwaps((all) => {
      if (!(ref in all)) return all
      const { [ref]: _gone, ...rest } = all
      return rest
    })
    const next = L.close(current.current, ref)
    setLayout(next, ref)
    focusTimes.current.delete(ref)
    const opener = openers.current.get(ref)
    openers.current.delete(ref)
    const state = window.history.state as { usr?: { panel?: string } } | null
    if (windowClass === 'compact' && state?.usr?.panel === ref) {
      pendingSearch.current = null
      navigate(-1)
    } else writeUrl(L.refsOf(next))
    focusOpener(ref, opener)
  }

  // A narrower window: the dock gives way as it would for a new panel (no snackbar).
  useEffect(() => {
    if (windowClass !== 'expanded') return
    const layout = current.current
    if (L.dockWidth(layout) <= viewport.w - L.RAIL - L.PAGE_MIN) return
    const newest = L.refsOf(layout).reduce<PanelRef | null>(
      (best, ref) => (best === null || lastFocus(ref) > lastFocus(best) ? ref : best),
      null,
    )
    setLayout(L.fit(layout, viewport.w, lastFocus, newest).layout)
  }, [viewport.w, windowClass, lastFocus, setLayout])

  const api: WorkspaceApi = {
    layout,
    windowClass,
    open,
    close,
    rename: (from, to) => {
      const next = L.rename(current.current, from, to)
      if (next === current.current) return
      moveTracking(from, to)
      setSwaps((all) => {
        const { [from]: was, ...rest } = all
        return was && L.placeOf(next, to) ? { ...rest, [to]: was } : rest
      })
      setLayout(next)
      writeUrl(L.refsOf(next))
    },
    backOf: (ref) => swaps[ref]?.back.at(-1) ?? null,
    back: (ref) => {
      const back = swaps[ref]?.back ?? []
      const previous = back.at(-1)
      if (!previous) return
      // Opened on its own meanwhile: that panel is the one to go back to.
      if (L.placeOf(current.current, previous)) {
        closeNow(ref)
        focus(previous)
        return
      }
      swap(ref, previous, back.slice(0, -1))
    },
    frameKey: (ref) => swaps[ref]?.frame ?? ref,
    focus,
    minimise: (ref) => {
      exits.current.set(ref, { to: 'shelf' })
      setLayout(L.minimise(current.current, ref), ref)
      announce(t('panel.said.minimised', { title: titleOf(ref) }))
      window.requestAnimationFrame(() => document.getElementById('main')?.focus())
    },
    float: (ref, asked) => {
      // Without a box (the menu's Float), where this kind last floated.
      const remembered = rememberOf(ref)?.box
      const box =
        asked ??
        (remembered
          ? L.keepInside(remembered, viewport)
          : L.nextFloatBox(current.current, viewport))
      setLayout(L.float(current.current, ref, box))
      remember(ref, { mode: 'float', box })
      focusTitle(ref)
    },
    dockRight: (ref) => {
      setLayout(afterDrop(current.current, ref, { action: 'dockRight' }))
      remember(ref, { mode: 'dock' })
      focusTitle(ref)
    },
    dockBeside: (ref, target) => {
      setLayout(afterDrop(current.current, ref, { action: 'beside', target }))
      remember(ref, { mode: 'dock' })
      focusTitle(ref)
    },
    stackBelow: (ref, target) => {
      setLayout(afterDrop(current.current, ref, { action: 'stack', target }))
      remember(ref, { mode: 'dock' })
      focusTitle(ref)
    },
    maximise: (ref) => setLayout(L.maximise(current.current, ref)),
    resizeColumn: (index, width) => {
      const next = L.resizeColumn(current.current, index, width, viewport.w)
      setLayout(next, null, false)
      const column = next.columns[index]
      if (column) for (const ref of column.refs) remember(ref, { width: column.width })
    },
    setSplit: (index, split, height) =>
      setLayout(L.setSplit(current.current, index, split, height)),
    moveFloat: (ref, asked) => {
      const box = L.keepInside(asked, viewport)
      setLayout(L.moveFloat(current.current, ref, box))
      remember(ref, { box })
    },
    touch,
    lastFocus,
    // Not cleared on read: StrictMode runs state initialisers twice.
    takeOrigin: (ref) => {
      const origin = origins.current.get(ref) ?? null
      return origin && performance.now() - origin.at < 1000 ? origin : null
    },
    exitTo: (ref) => exits.current.get(ref) ?? null,
    flashes,
    announce: (text) => announce(text),
    snap,
    previewDrop: (ref, zone) => {
      const landing =
        zone && zone.action !== 'float'
          ? (placePanels(afterDrop(current.current, ref, zone), viewport).find(
              (panel) => panel.ref === ref,
            )?.box ?? null)
          : null
      setSnap((shown) => (sameBox(shown, landing) ? shown : landing))
    },
  }
  function announce(text: string) {
    // A repeat of the same words is still read out.
    setAnnouncement('')
    window.requestAnimationFrame(() => setAnnouncement(text))
  }

  // The page area: what the dock leaves beside the rail.
  const dock = windowClass === 'expanded' ? L.dockWidth(layout) : 0
  const pageWidth = windowClass === 'compact' ? viewport.w : Math.max(0, viewport.w - L.RAIL - dock)
  const page = useMemo(() => ({ width: pageWidth, wide: pageWidth >= 1024 - L.RAIL }), [pageWidth])
  // `open` for the rows of lists, the same function for the provider's life (#191): it calls the
  // newest one, so the rows never render again because the workspace changed.
  const latestOpen = useRef(open)
  useEffect(() => {
    latestOpen.current = open
  })
  const openPanel = useCallback<WorkspaceApi['open']>(
    (ref, from, options) => latestOpen.current(ref, from, options),
    [],
  )
  return (
    <WorkspaceContext.Provider value={api}>
      <OpenPanelContext.Provider value={openPanel}>
        <PageAreaContext.Provider value={page}>
          {children}
          <div className="sr-only" role="status" aria-live="polite">
            {announcement}
          </div>
          <Modal
            open={asking !== null}
            onClose={() => setAsking(null)}
            variant="dialog"
            icon="upload"
            title={t('panel.sendingTitle')}
            description={t('panel.sendingBody')}
          >
            <ModalActions>
              <Button variant="text" onClick={() => setAsking(null)}>
                {t('panel.keepOpen')}
              </Button>
              <Button
                variant="text"
                onClick={() => {
                  const ref = asking
                  setAsking(null)
                  if (ref) closeNow(ref)
                }}
              >
                {t('panel.closeAnyway')}
              </Button>
              <Button
                data-autofocus
                onClick={() => {
                  const ref = asking
                  setAsking(null)
                  if (ref) api.minimise(ref)
                }}
              >
                {t('panel.minimise')}
              </Button>
            </ModalActions>
          </Modal>
        </PageAreaContext.Provider>
      </OpenPanelContext.Provider>
    </WorkspaceContext.Provider>
  )
}
