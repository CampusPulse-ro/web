import { AnimatePresence, m } from 'motion/react'
import { useState, type KeyboardEventHandler } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { ActivityView } from '../activities/ActivityViewLazy'
import { useCourseLooks } from '../activities/courseLook'
import { CvDeadlineRow } from '../activities/CvDeadlineRow'
import { CvNotice } from '../activities/CvNotice'
import { rememberActivity } from '../activities/hints'
import { cachedPanelInfo } from '../activities/info'
import { bucketOf, buckets, lateFirst, type Bucket, type DueItem } from '../activities/items'
import { useDueItems } from '../activities/useDueItems'
import { openDueOutside } from '../activities/useOpenDue'
import { isRef, type PanelRef } from '../activities/refs'
import type { Deadline } from '../api/client'
import { cvProblemOf } from '../api/useCampusVirtualActivities'
import { useSetDeadlineDone } from '../api/useDeadlines'
import { useAuth } from '../auth'
import { useWaitMessage } from '../auth/codeFlow'
import { AccountButton } from '../components/AccountButton'
import { Button } from '../components/Button'
import { DeadlineRow } from '../components/DeadlineRow'
import { NothingDue } from '../components/DueRows'
import { EmptyState } from '../components/EmptyState'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { FoldList } from '../components/FoldList'
import { Icon } from '../components/Icon'
import { List, SectionTitle } from '../components/List'
import { MenuButton } from '../components/Menu'
import { TwoPanes } from '../components/Pane'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { TopAppBar } from '../components/TopAppBar'
import { DeadlineSheet, type Editing } from '../deadlines/DeadlineSheet'
import { haptic } from '../design/haptics'
import { useReducedMotion, useWindowClass } from '../design/media'
import { unfold } from '../design/motion'
import { useMinute } from '../i18n/format'
import { usePageArea, useWorkspace } from '../workspace/context'
import { PANE_TITLE, usePaneFocus } from '../workspace/usePaneFocus'
import { openOutside } from '../addresses'

/**
 * Deadlines: Campus Virtual's (its timeline, `GET /me/campus-virtual/deadlines`) and the
 * student's own (`/me/deadlines`), grouped by how soon they're due. With room for two panes it is
 * D's list and detail: the detail pane is the activity view itself (`?item=<ref>`), and ⋮ →
 * Open beside moves it into a workspace panel. Narrower, a row opens the activity in place (a
 * panel, a side sheet, or a screen on the phone). Own deadlines are ticked off here and added
 * with Add.
 */
export function DeadlinesPage() {
  const { t } = useTranslation()
  const location = useLocation()
  // The detail pane's item is a parameter, not a path: choosing one keeps focus in the list.
  const selectedParam = new URLSearchParams(location.search).get('item')
  const { compact } = useWindowClass()
  const page = usePageArea()
  const ws = useWorkspace()
  const navigate = useNavigate()
  const { items, ended, own, cv, empty, now } = useDueItems({ past: true })
  const twoPanes = page.wide && !compact
  const wanted = selectedParam && isRef(selectedParam) ? selectedParam : null
  // The detail pane shows the chosen one, else the student's own that the list shows first. Never a Campus Virtual one the student didn't choose: opening its panel reads it there,
  // and Campus Virtual logs that as the student viewing it (an assignment's feedback, say).
  const undone = items.filter((item) => !item.done)
  const fallback = [
    ...lateFirst(
      undone.filter((item) => item.dueAt < now),
      false,
    ).shown,
    ...undone.filter((item) => item.dueAt >= now),
  ].find((item) => item.source === 'own' && item.ref)
  // A chosen one stays even when it leaves the list (just handed in: its receipt shows).
  const selectedRef: PanelRef | null = twoPanes ? (wanted ?? fallback?.ref ?? null) : null

  const pane = usePaneFocus(selectedRef)

  const select = (ref: PanelRef | null) => {
    // The address as it is now: the workspace may have just written its own part (`open`).
    const params = new URLSearchParams(window.location.search)
    if (ref) params.set('item', ref)
    else params.delete('item')
    const search = params.toString()
    navigate({ pathname: '/deadlines', search: search ? `?${search}` : '' }, { replace: true })
  }

  const open = (item: DueItem, from: HTMLElement) => {
    if (item.source === 'cv') rememberActivity(item.deadline)
    if (!item.ref) {
      // A Campus Virtual deadline without an activity (a course or site event): its page there.
      if (item.source === 'cv') openDueOutside(item)
      return
    }
    if (twoPanes) {
      pane.opening(item.ref)
      select(item.ref)
    } else ws.open(item.ref, from)
  }

  const list = (
    <DeadlinesList
      items={items}
      ended={ended}
      own={own}
      cv={cv}
      empty={empty}
      selected={selectedRef}
      onOpen={open}
      twoPanes={twoPanes}
    />
  )
  // One tree whether or not the detail pane fits (#197): "Open beside" docks a panel, which can take
  // the room for two panes, and the list stays as it is.
  return (
    <TwoPanes side={list} single={!twoPanes}>
      {!twoPanes ? null : selectedRef ? (
        <DetailPane
          key={selectedRef}
          panelRef={selectedRef}
          onKeyDown={pane.onKeyDown}
          onOpenBeside={() => {
            select(null)
            ws.open(selectedRef)
          }}
          onGone={() => select(null)}
        />
      ) : (
        <div className="flex h-full items-center justify-center p-8">
          <EmptyState icon="checklist" title={t('deadlines.nothingSelected')} />
        </div>
      )}
    </TwoPanes>
  )
}

function DeadlinesList({
  items,
  ended,
  own,
  cv,
  empty,
  selected,
  onOpen,
  twoPanes,
}: {
  items: DueItem[]
  /** Past assignments gone from the timeline (Past only). */
  ended: DueItem[]
  own: ReturnType<typeof useDueItems>['own']
  cv: ReturnType<typeof useDueItems>['cv']
  empty: ReturnType<typeof useDueItems>['empty']
  selected: PanelRef | null
  onOpen: (item: DueItem, from: HTMLElement) => void
  twoPanes: boolean
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { compact } = useWindowClass()
  const reduced = useReducedMotion()
  const looks = useCourseLooks()
  const now = useMinute()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  // Kept here, not in the row: ticking moves the row to another group, which remounts it.
  const setDone = useSetDeadlineDone((error) =>
    snack(waitMessage(error) ?? t('deadlines.doneFailed')),
  )
  const toggle = (deadline: Deadline, done: boolean) => {
    setDone.mutate({ id: deadline.id, done })
    if (done) {
      haptic('success')
      snack(t('deadlines.markedDone', { title: deadline.title }), {
        label: t('deadlines.undo'),
        onClick: () => setDone.mutate({ id: deadline.id, done: false }),
      })
    }
  }
  const [editing, setEditing] = useState<Editing>(null)
  const [allLate, setAllLate] = useState(false)
  const add = () => setEditing({ mode: 'add' })

  const linked = user?.uptLinked ?? false
  const cvProblem = linked ? cvProblemOf(cv.error) : 'notLinked'
  const cvShown = linked && cv.data !== undefined && cvProblem !== 'notConnected'
  /** Its first read, or a list with nothing in it that is too old to say so. */
  const isCvAwaited = cv.isPending || (items.length === 0 && empty === 'waiting')
  const isClosed = (item: DueItem) => item.source === 'cv' && item.closed
  const open = items.filter((item) => !item.done && !isClosed(item))
  // Done: ticked off ahead of the date. Past (#185): every deadline whose date has gone that
  // needs nothing more here: done ones, closed assignments, and assignments the timeline has
  // dropped (handed in, or over). Overdue ones that can still be done stay in Overdue.
  const done = items
    .filter((item) => item.done && item.dueAt >= now)
    .sort((a, b) => a.dueAt - b.dueAt)
  const past = [
    ...items.filter((item) => (item.done && item.dueAt < now) || isClosed(item)),
    ...ended,
  ].sort((a, b) => b.dueAt - a.dueAt)
  const grouped = new Map<Bucket, DueItem[]>()
  for (const item of open) {
    const bucket = bucketOf(item.dueAt, now)
    grouped.set(bucket, [...(grouped.get(bucket) ?? []), item])
  }

  const late = grouped.get('overdue') ?? []
  // One that is selected beside the list is in the list.
  const lateOpen =
    allLate ||
    (selected !== null &&
      late.some((item) => item.ref === selected) &&
      !lateFirst(late, false).shown.some((item) => item.ref === selected))
  const { shown: lateShown, more: moreLate } = lateFirst(late, lateOpen)

  const row = (item: DueItem) =>
    item.source === 'cv' ? (
      <CvDeadlineRow
        item={item}
        look={looks(item.deadline.course)}
        now={now}
        selected={selected !== null && item.ref === selected}
        onOpen={(from) => onOpen(item, from)}
      />
    ) : (
      <DeadlineRow
        deadline={item.deadline}
        now={now}
        selected={selected !== null && item.ref === selected}
        onToggle={(value) => toggle(item.deadline, value)}
        onOpen={(from) => onOpen(item, from)}
      />
    )

  const folded = [
    {
      icon: 'doneAll' as const,
      label: t('deadlines.groups.doneCount', { count: done.length }),
      items: done,
    },
    {
      icon: 'history' as const,
      label: t('deadlines.groups.pastCount', { count: past.length }),
      items: past,
    },
  ]
  // The student's own fold in and out where they are added, ticked off or deleted. Campus Virtual's
  // are just there: dozens of them can come at once.
  const comesAndGoes = (group: DueItem[]) =>
    unfold(reduced || group.some((item) => item.source === 'cv'))
  const listed = (item: DueItem) => (
    <m.li key={item.key} {...comesAndGoes([item])}>
      {row(item)}
    </m.li>
  )

  return (
    <div className={compact ? '' : twoPanes ? 'pl-4' : 'mx-auto max-w-180 px-6'}>
      <title>{t('pageTitle', { page: t('nav.deadlines') })}</title>
      <TopAppBar
        large={compact}
        title={t('deadlines.title')}
        subtitle={cvShown ? t('deadlines.subtitleBoth') : t('deadlines.subtitle')}
        actions={
          compact ? (
            <AccountButton />
          ) : (
            <Button variant="tonal" icon="add" className="mr-1" onClick={add}>
              {t('deadlines.addShort')}
            </Button>
          )
        }
      />

      <div className={`flex flex-col gap-0 px-4 ${compact ? 'pb-24' : 'pb-8'}`}>
        <SavedDataNotice query={own} className="mb-2" />
        {cvProblem && (
          <CvNotice
            problem={cvProblem}
            context="deadlines"
            savedAt={cv.data ? cv.dataUpdatedAt : null}
            onRetry={() => void cv.refetch()}
            retrying={cv.isFetching}
            className="mb-2"
          />
        )}

        {own.isPending ? (
          own.fetchStatus === 'paused' ? (
            <NothingSaved />
          ) : (
            <ListSkeleton label={t('deadlines.loading')} />
          )
        ) : own.isError && !own.data ? (
          <LoadError className="mt-2" onRetry={() => void own.refetch()} retrying={own.isFetching}>
            {t('deadlines.loadFailed')}
          </LoadError>
        ) : items.length === 0 && ended.length === 0 && linked && waitingOffline(cv) ? (
          // Campus Virtual's part waits for a connection: not "No deadlines yet" before it's in.
          <NothingSaved />
        ) : items.length === 0 && ended.length === 0 && empty !== 'waiting' ? (
          <EmptyState
            icon="checklist"
            title={
              empty === 'saved'
                ? t('deadlines.nothingSaved')
                : empty === 'own'
                  ? t('deadlines.nothingOwn')
                  : t('deadlines.emptyTitle')
            }
            action={
              <Button icon="add" onClick={add}>
                {t('deadlines.add')}
              </Button>
            }
          >
            {empty === 'nothing' ? t('deadlines.emptyBodyBoth') : t('deadlines.emptyBody')}
          </EmptyState>
        ) : (
          <>
            {linked && cv.fetchStatus === 'fetching' && isCvAwaited && (
              <ListSkeleton label={t('deadlines.loadingCv')} />
            )}
            {open.length === 0 &&
              (empty === 'nothing' || empty === 'unlinked' ? (
                <EmptyState icon="celebration" shape="sunny" title={t('deadlines.allDone')} />
              ) : (
                <NothingDue empty={empty}>{t('deadlines.allDone')}</NothingDue>
              ))}
            <AnimatePresence initial={false}>
              {buckets.map((bucket) => {
                const group = grouped.get(bucket)
                if (!group) return null
                return (
                  <m.section
                    key={bucket}
                    aria-labelledby={`due-${bucket}`}
                    {...comesAndGoes(group)}
                  >
                    <SectionTitle
                      id={`due-${bucket}`}
                      count={group.length}
                      danger={bucket === 'overdue'}
                      icon={bucket === 'overdue' ? 'warning' : undefined}
                    >
                      {t(`deadlines.groups.${bucket}`)}
                    </SectionTitle>
                    <List>
                      <AnimatePresence initial={false}>
                        {(bucket === 'overdue' ? lateShown : group).map(listed)}
                      </AnimatePresence>
                    </List>
                    {bucket === 'overdue' && moreLate > 0 && (
                      <Button
                        variant="text"
                        size="sm"
                        icon={lateOpen ? 'keyboardArrowUp' : 'keyboardArrowDown'}
                        aria-expanded={lateOpen}
                        className="mt-1"
                        onClick={() => setAllLate(!lateOpen)}
                      >
                        {lateOpen
                          ? t('deadlines.showFewerLate')
                          : t('deadlines.showAllLate', { count: group.length })}
                      </Button>
                    )}
                  </m.section>
                )
              })}
              {folded.map(
                ({ icon, label, items: inside }) =>
                  inside.length > 0 && (
                    <m.section key={icon} className="pt-6" {...comesAndGoes(inside)}>
                      <FoldList icon={icon} label={label}>
                        <AnimatePresence initial={false}>{inside.map(listed)}</AnimatePresence>
                      </FoldList>
                    </m.section>
                  ),
              )}
            </AnimatePresence>
          </>
        )}

        <p className="m-0 mt-8 flex items-start gap-2 px-1 text-body-s text-on-surface-variant">
          <Icon name="info" size={16} className="mt-px" />
          <span>{cvShown ? t('deadlines.aboutBoth') : t('deadlines.aboutOwn')}</span>
        </p>
      </div>

      {compact && (
        <button type="button" className="cp-fab cp-state" onClick={add}>
          <Icon name="add" />
          {t('deadlines.addShort')}
        </button>
      )}

      <DeadlineSheet editing={editing} onClose={() => setEditing(null)} />
    </div>
  )
}

function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-0.5 pt-2">
      <Skeleton className="mb-2 h-5 w-32" />
      <Skeleton className="h-18 rounded-t-lg-inc rounded-b-xs" />
      <Skeleton className="h-18 rounded-xs" />
      <Skeleton className="h-18 rounded-t-xs rounded-b-lg-inc" />
    </div>
  )
}

/**
 * The detail pane: the activity view in its "pane" frame (`courses-ux-spec` decision 2), with ⋮ →
 * Open beside (into a workspace panel), Open on Campus Virtual and Copy link.
 */
function DetailPane({
  panelRef,
  onKeyDown,
  onOpenBeside,
  onGone,
}: {
  panelRef: PanelRef
  onKeyDown: KeyboardEventHandler<HTMLElement>
  onOpenBeside: () => void
  onGone: () => void
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const info = cachedPanelInfo(panelRef)
  const cvUrl = info?.kind === 'cv' ? info.cvUrl : null
  return (
    <div data-activity-frame="" className="flex min-h-full flex-col" onKeyDown={onKeyDown}>
      <div className="cp-appbar">
        <span className="w-2" />
        <h2 className="m-0 min-w-0 flex-1 truncate px-2 text-title-m text-on-surface-variant">
          {t('deadlines.details')}
        </h2>
        <div className="flex flex-none items-center gap-1 pr-1">
          <MenuButton
            label={t('panel.moreShort')}
            entries={[
              { label: t('panel.openBeside'), icon: 'dockToLeft', onSelect: onOpenBeside },
              ...(cvUrl
                ? [
                    {
                      label: t('activity.openOnCv'),
                      icon: 'openInNew' as const,
                      onSelect: () => openOutside(cvUrl),
                    },
                  ]
                : []),
              {
                label: t('panel.copyLink'),
                icon: 'link',
                onSelect: () => {
                  const url = new URL(window.location.origin + '/deadlines')
                  url.searchParams.set('open', panelRef)
                  void navigator.clipboard
                    ?.writeText(url.toString())
                    .then(() => snack(t('panel.linkCopied')))
                    .catch(() => snack(t('panel.linkNotCopied')))
                },
              },
            ]}
          />
        </div>
      </div>
      <div className="mx-auto w-full max-w-260 px-8 pt-2 pb-10">
        <ActivityView panelRef={panelRef} frame="pane" titleId={PANE_TITLE} onGone={onGone} />
      </div>
    </div>
  )
}
