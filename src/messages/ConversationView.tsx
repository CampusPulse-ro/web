import { onlineManager } from '@tanstack/react-query'
import {
  Fragment,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { cvProblemOf } from '../api/useCampusVirtualActivities'
import {
  deleteConversation,
  markConversationRead,
  messagesOf,
  sendContactRequest,
  sendMessage,
  setBlocked,
  setConversationFlag,
  startConversation,
  useConversation,
  usePerson,
  useUnread,
  type ChatMessage,
  type ChatPerson,
} from '../api/useCvChat'
import { useCvFileLinks } from '../api/useCvCourses'
import type { Frame } from '../activities/ActivityView'
import { CvNotice } from '../activities/CvNotice'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { MenuButton, type MenuEntry } from '../components/Menu'
import { Modal, ModalActions } from '../components/Modal'
import { Skeleton } from '../components/Skeleton'
import { NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { useSnackbar } from '../components/snackbarContext'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { useDateTimeFormat, useMinute } from '../i18n/format'
import { MessageComposer } from './Composer'
import { conversationIdWith } from './identity'
import { convRef, dmRef } from '../activities/refs'
import { CoveredContext, useWorkspace } from '../workspace/context'
import {
  firstUnread,
  groupMessages,
  otherOf,
  useContextLine,
  useConversationName,
  useDayLabel,
  usePersonLine,
} from './model'
import { ChatAvatar } from './ChatAvatar'

function subscribeOnline(listener: () => void) {
  return onlineManager.subscribe(listener)
}

/** The element that scrolls the view: the panel's body, the pane, or the phone's screen. */
function scrollerOf(element: HTMLElement | null): HTMLElement | null {
  for (let node = element?.parentElement ?? null; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return node
  }
  return null
}

/** URLs in a message's text as links (a new tab); the rest stays text. */
function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g)
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <a
        key={index}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all underline underline-offset-2"
      >
        {part}
      </a>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  )
}

interface Pending {
  key: string
  text: string
  failed: boolean
}

/**
 * A conversation (`courses-ux/08` §8.4–8.7), in a panel, the Messages page's pane or a phone
 * screen: who it is with, Star and Mute, ⋮ (members, block, delete); the messages by day, mine on
 * the right, runs from one sender sharing a time, a New divider where the unread ones start; older
 * ones load on scrolling up. Opening it marks it read on Campus Virtual (Sebastian's decision).
 * Sending has no dialog: the Send names the recipient; a message shows at once as Sending, then
 * comes back from Campus Virtual, or says Not sent with Try again and keeps its text. With a
 * person and no conversation yet (`dm:`), the first message makes it.
 */
export function ConversationView({
  conversationId,
  userId,
  frame,
  titleId,
  onGone,
  onOpenBeside,
}: {
  conversationId?: string
  userId?: string
  frame: Frame
  titleId?: string
  onGone?: () => void
  /** In the Messages page's pane: its menu also opens the conversation as a panel. */
  onOpenBeside?: () => void
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const now = useMinute()
  const format = useDateTimeFormat()
  const dayLabel = useDayLabel()
  const nameOf = useConversationName()
  const contextOf = useContextLine()
  const personLine = usePersonLine()
  const online = useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline())
  const person = usePerson(userId ?? null)
  const [startedId, setStartedId] = useState<string | null>(null)
  // The person's conversation: from their card, a list the cache has, or the first message sent.
  const [knownId] = useState(() => (userId ? conversationIdWith(userId) : null))
  const id = conversationId ?? person.data?.conversationId ?? knownId ?? startedId ?? null
  const conv = useConversation(id)
  const unread = useUnread(true)
  const conversation = conv.data?.pages[0]?.conversation ?? null
  const messages = messagesOf(conv.data)
  const other: ChatPerson | null = conversation
    ? otherOf(conversation)
    : (person.data?.person ?? null)
  const name = conversation ? nameOf(conversation) : (person.data?.person.fullName ?? '')
  const draftKey = other ? `dm:${other.id}` : `conv:${id ?? ''}`

  // Opened as `conv:<id>` and it is private: it becomes its person's panel (one identity, #101).
  const ws = useWorkspace()
  const otherId = conversation?.kind === 'private' ? other?.id : undefined
  useEffect(() => {
    if (frame === 'panel' && conversationId && otherId)
      ws.rename(convRef(conversationId), dmRef(otherId))
  }, [frame, conversationId, otherId, ws])

  const [pending, setPending] = useState<Pending[]>([])
  const [confirm, setConfirm] = useState<'block' | 'unblock' | 'request' | 'delete' | null>(null)
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1)
  const [busy, setBusy] = useState(false)
  const [members, setMembers] = useState(false)
  const [said, setSaid] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const [seen, setSeen] = useState<string | null>(null)

  // Where the New divider goes: fixed when the conversation is first shown (opening reads it).
  const [newFrom, setNewFrom] = useState<string | null | undefined>(undefined)
  // Only from a fresh read: a saved copy says nothing of what arrived since.
  if (newFrom === undefined && conversation && conv.isSuccess && conv.isFetchedAfterMount)
    setNewFrom(firstUnread(messages, conversation.unread))

  // Shown is read: on Campus Virtual too, and again when something arrives while it is open (not
  // while another screen covers it, on the phone).
  const covered = useContext(CoveredContext)
  useEffect(() => {
    if (covered || !conversation || conversation.unread === 0) return
    if (document.visibilityState === 'visible')
      void markConversationRead(conversation).catch(() => undefined)
  }, [conversation, covered])

  // The badge's count rose: something new arrived, maybe here. Read the conversation again.
  const refetch = conv.refetch
  const lastCount = useRef<number | undefined>(undefined)
  useEffect(() => {
    const count = unread.data?.messages
    if (id && count !== undefined && lastCount.current !== undefined && count > lastCount.current)
      void refetch()
    lastCount.current = count
  }, [unread.data?.messages, id, refetch])

  // Opened at the New divider, else at the end.
  const opened = useRef(false)
  const last = messages[messages.length - 1]
  const lastId = last?.id
  useLayoutEffect(() => {
    const scroller = scrollerOf(root.current)
    if (!scroller || !conv.isSuccess) return
    if (!opened.current) {
      opened.current = true
      const divider = root.current?.querySelector<HTMLElement>('[data-new-divider]')
      if (divider) divider.scrollIntoView({ block: 'center' })
      else scroller.scrollTop = scroller.scrollHeight
      return
    }
    // Something arrived (or was sent): follow it when the student was at the end.
    if (atBottom.current || last?.own) scroller.scrollTop = scroller.scrollHeight
  }, [lastId, last?.own, conv.isSuccess, pending.length])

  // Older messages keep the student's place: the content grows above what they read.
  const firstId = messages[0]?.id
  const height = useRef<{ firstId?: string; height: number }>({ height: 0 })
  useLayoutEffect(() => {
    const scroller = scrollerOf(root.current)
    if (!scroller) return
    const before = height.current
    if (before.firstId && firstId && firstId !== before.firstId && before.height)
      scroller.scrollTop += scroller.scrollHeight - before.height
    height.current = { firstId, height: scroller.scrollHeight }
  })

  // Scrolling: whether the student is at the end (new ones follow), and older ones near the top.
  const fetchOlder = conv.fetchNextPage
  const hasOlder = conv.hasNextPage
  const loadingOlder = conv.isFetchingNextPage
  useEffect(() => {
    const scroller = scrollerOf(root.current)
    if (!scroller) return
    const onScroll = () => {
      const bottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80
      atBottom.current = bottom
      if (bottom) setSeen(lastId ?? null)
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && hasOlder && !loadingOlder)
          void fetchOlder()
      },
      { root: scroller, rootMargin: '200px 0px 0px 0px' },
    )
    if (top.current) observer.observe(top.current)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [lastId, hasOlder, loadingOlder, fetchOlder])

  // New ones from the others below the student's place: "2 new messages ↓".
  const seenAt = seen ? messages.findIndex((message) => message.id === seen) : -1
  const below = seenAt >= 0 ? messages.slice(seenAt + 1).filter((message) => !message.own) : []

  // Incoming messages are read out (not the student's own), once each.
  const announced = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!last) return
    if (announced.current !== undefined && announced.current !== last.id && !last.own) {
      const author =
        conversation?.members.find((member) => member.id === last.authorId)?.fullName ?? name
      setSaid(t('msg.incoming', { name: author, text: last.text }))
    }
    announced.current = last.id
  }, [last, conversation, name, t])

  const photos = useCvFileLinks(
    [conversation?.photo?.fileId, other?.photo?.fileId].filter((x): x is string => !!x),
  ).data
  const photoUrl = (fileId?: string | null) => (fileId ? photos?.get(fileId) : undefined)

  if ((id && waitingOffline(conv)) || (userId && !id && waitingOffline(person)))
    return <NothingSaved />
  if ((id && conv.isPending) || (userId && !id && person.isPending))
    return (
      <div role="status" aria-label={t('msg.loading')} className="flex flex-col gap-3 py-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton
            key={i}
            className={`h-12 w-3/5 rounded-lg-inc ${i % 2 ? 'self-end' : 'self-start'}`}
          />
        ))}
      </div>
    )
  const problem = cvProblemOf(conv.error ?? person.error)
  if (!conversation && !person.data)
    return problem ? (
      <CvNotice
        problem={problem}
        context="conversation"
        onRetry={() => {
          void conv.refetch()
          void person.refetch()
        }}
        retrying={conv.isFetching || person.isFetching}
      />
    ) : (
      <p className="m-0 text-body-l text-on-surface-variant">{t('msg.gone')}</p>
    )

  const send = async (text: string, key = `p${Date.now()}`) => {
    setPending((list) => [...list.filter((p) => p.key !== key), { key, text, failed: false }])
    try {
      if (id) await sendMessage(id, text)
      else if (userId) {
        const detail = await startConversation(userId, text)
        setStartedId(detail.conversation.id)
      }
      setPending((list) => list.filter((p) => p.key !== key))
    } catch (error) {
      setPending((list) => list.map((p) => (p.key === key ? { ...p, failed: true } : p)))
      if (error instanceof ApiError && error.status === 422) snack(t('msg.refused'))
    }
  }

  const flag = async (which: 'star' | 'mute', on: boolean) => {
    if (!conversation) return
    try {
      const after = await setConversationFlag(conversation, which, on)
      const text =
        which === 'star'
          ? t(on ? 'msg.starred' : 'msg.unstarred')
          : t(on ? 'msg.muted' : 'msg.unmuted')
      snack(text, {
        label: t('msg.undo'),
        onClick: () =>
          void setConversationFlag(after, which, !on).catch(() => snack(t('msg.failed'))),
      })
    } catch {
      snack(t('msg.failed'))
    }
  }

  const act = async () => {
    if (!confirm) return
    if (confirm === 'delete' && deleteStep === 1) return setDeleteStep(2)
    setBusy(true)
    try {
      if (confirm === 'delete' && id) {
        await deleteConversation(id)
        snack(t('msg.deleted'))
        setConfirm(null)
        onGone?.()
        return
      }
      if (other && (confirm === 'block' || confirm === 'unblock')) {
        const after = await setBlocked(other.id, confirm === 'block')
        // Moodle answers yes but doesn't block those who may message anyone (teaching staff).
        snack(
          confirm === 'unblock'
            ? t('msg.unblocked')
            : after.person.blocked
              ? t('msg.blocked', { name: other.fullName })
              : t('msg.cantBlock', { name: other.fullName }),
        )
      }
      if (other && confirm === 'request') {
        await sendContactRequest(other.id)
        snack(t('msg.requestSent'))
      }
      if (id) void conv.refetch()
    } catch {
      snack(t('msg.failed'))
    } finally {
      setBusy(false)
      setConfirm(null)
      setDeleteStep(1)
    }
  }

  // Why the student can't write here, with what they can do about it.
  let cant: ReactNode = null
  if (other?.blocked)
    cant = (
      <>
        {t('msg.youBlocked', { name: other.fullName })}
        <Button variant="text" size="sm" onClick={() => setConfirm('unblock')}>
          {t('msg.unblock')}
        </Button>
      </>
    )
  else if (other && other.requiresContact && !other.isContact)
    cant = other.contactRequestSent ? (
      t('msg.requestPending', { name: other.fullName })
    ) : (
      <>
        {t('msg.contactsOnly', { name: other.fullName })}
        <Button variant="text" size="sm" icon="personAdd" onClick={() => setConfirm('request')}>
          {t('msg.sendRequest')}
        </Button>
      </>
    )
  else if (other && (other.deleted || !other.canMessage))
    cant = t('msg.cantMessage', { name: other.fullName })
  else if (conversation && !conversation.canSend) cant = t('msg.cantMessage', { name })

  const context = conversation ? contextOf(conversation) : other ? personLine(other) : null
  const days = groupMessages(messages)
  const menu: MenuEntry[] = [
    ...(onOpenBeside
      ? [{ label: t('panel.openBeside'), icon: 'dockToLeft' as const, onSelect: onOpenBeside }]
      : []),
    ...(conversation?.kind === 'group'
      ? [{ label: t('msg.membersMenu'), icon: 'groups' as const, onSelect: () => setMembers(true) }]
      : []),
    ...(other
      ? [
          other.blocked
            ? {
                label: t('msg.unblock'),
                icon: 'block' as const,
                onSelect: () => setConfirm('unblock'),
              }
            : {
                label: t('msg.block'),
                icon: 'block' as const,
                onSelect: () => setConfirm('block'),
              },
        ]
      : []),
    ...(conversation
      ? [{ label: t('msg.delete'), icon: 'delete' as const, onSelect: () => setConfirm('delete') }]
      : []),
  ]
  const surface = frame === 'screen' ? 'bg-surface' : 'bg-surface-container-low'
  const pad = frame === 'panel' ? '-bottom-6 pb-6' : '-bottom-10 pb-10'

  return (
    <div ref={root} className="flex min-h-full flex-1 flex-col gap-3">
      <VisuallyHidden live>{said}</VisuallyHidden>
      <div className="flex items-center gap-3">
        <ChatAvatar
          name={name}
          self={conversation?.kind === 'self'}
          group={conversation?.kind === 'group'}
          url={photoUrl(conversation?.photo?.fileId ?? other?.photo?.fileId)}
          size={frame === 'panel' ? 40 : 48}
        />
        <div className="min-w-0 flex-1">
          {frame !== 'panel' && (
            <h2
              id={titleId}
              tabIndex={titleId ? -1 : undefined}
              className="m-0 truncate text-title-l outline-none"
            >
              {name}
            </h2>
          )}
          {context && <p className="m-0 truncate text-body-m text-on-surface-variant">{context}</p>}
          {other?.online && (
            <p className="m-0 flex items-center gap-1.5 text-label-m text-on-surface-variant">
              <span aria-hidden="true" className="size-2 rounded-full bg-live" />
              {t('person.online')}
            </p>
          )}
        </div>
        <div className="flex flex-none items-center">
          {conversation && (
            <>
              <IconButton
                icon={conversation.starred ? 'starFill' : 'star'}
                label={t('msg.star')}
                aria-pressed={conversation.starred}
                className={conversation.starred ? 'text-primary' : ''}
                onClick={() => void flag('star', !conversation.starred)}
              />
              <IconButton
                icon={conversation.muted ? 'notificationsOff' : 'notifications'}
                label={t('msg.mute')}
                aria-pressed={conversation.muted}
                onClick={() => void flag('mute', !conversation.muted)}
              />
            </>
          )}
          {menu.length > 0 && <MenuButton label={t('msg.more')} entries={menu} />}
        </div>
      </div>
      {conversation?.kind === 'self' && (
        <p className="m-0 text-body-m text-on-surface-variant">{t('msg.selfNote')}</p>
      )}
      {problem && conversation && (
        <CvNotice
          problem={problem}
          context="conversation"
          savedAt={conv.dataUpdatedAt || null}
          onRetry={() => void conv.refetch()}
          retrying={conv.isFetching}
        />
      )}

      <div ref={top} aria-hidden="true" />
      {loadingOlder && (
        <div role="status" aria-label={t('msg.loadingOlder')} className="flex flex-col gap-2">
          <Skeleton className="h-10 w-1/2 rounded-lg-inc" />
          <Skeleton className="h-10 w-2/5 self-end rounded-lg-inc" />
        </div>
      )}
      {!hasOlder && messages.length > 0 && id && (
        <p className="m-0 text-center text-body-s text-on-surface-variant">{t('msg.start')}</p>
      )}

      <div
        role="log"
        aria-live="off"
        aria-label={t('msg.log', { name })}
        className="flex flex-1 flex-col gap-3"
      >
        {messages.length === 0 && pending.length === 0 && (
          <p className="m-auto max-w-80 py-8 text-center text-body-m text-on-surface-variant">
            {conversation?.kind === 'self' ? t('msg.selfEmpty') : t('msg.noneYet', { name })}
          </p>
        )}
        {days.map((day) => (
          <section key={day.key} aria-label={dayLabel(day.at, now)} className="flex flex-col gap-3">
            <p className="m-0 self-center rounded-full bg-surface-container px-3 py-1 text-label-m text-on-surface-variant">
              {dayLabel(day.at, now)}
            </p>
            {day.runs.map((run) => {
              const author = run.own
                ? null
                : conversation?.members.find((member) => member.id === run.authorId)
              const lastOne = run.messages[run.messages.length - 1]
              const time = lastOne.sentAt ? format.time(Date.parse(lastOne.sentAt)) : ''
              return (
                <Fragment key={run.key}>
                  {run.messages.map((message) =>
                    message.id === newFrom ? (
                      <div
                        key={`new-${message.id}`}
                        data-new-divider=""
                        role="separator"
                        className="flex items-center gap-3 text-label-l text-primary"
                      >
                        <span className="h-px flex-1 bg-primary/40" />
                        {t('msg.newDivider')}
                        <span className="h-px flex-1 bg-primary/40" />
                      </div>
                    ) : null,
                  )}
                  <div className={`flex flex-col gap-0.5 ${run.own ? 'items-end' : 'items-start'}`}>
                    {conversation?.kind === 'group' && !run.own && (
                      <p className="m-0 px-3 text-label-m text-on-surface-variant">
                        {author?.fullName ?? t('msg.someone')}
                      </p>
                    )}
                    {run.messages.map((message, index) => (
                      <Bubble
                        key={message.id}
                        message={message}
                        last={index === run.messages.length - 1}
                        who={run.own ? t('msg.youSaid') : (author?.fullName ?? name)}
                        time={message.sentAt ? format.time(Date.parse(message.sentAt)) : ''}
                      />
                    ))}
                    <p className="m-0 flex items-center gap-1 px-2 text-label-m text-on-surface-variant tabular-nums">
                      {time}
                      {run.own && (
                        <>
                          <Icon name="done" size={14} />
                          <span className="sr-only">{t('msg.sent')}</span>
                        </>
                      )}
                    </p>
                  </div>
                </Fragment>
              )
            })}
          </section>
        ))}
        {pending.map((item) => (
          <div key={item.key} className="flex flex-col items-end gap-0.5">
            <div
              className={`ml-12 rounded-lg-inc rounded-br-xs px-4 py-2.5 text-body-l break-words whitespace-pre-wrap ${
                item.failed
                  ? 'bg-error-container text-on-error-container'
                  : 'bg-primary-container text-on-primary-container opacity-80'
              }`}
            >
              {item.text}
            </div>
            {item.failed ? (
              <div className="flex flex-wrap items-center justify-end gap-1 text-label-m text-error">
                <Icon name="error" size={16} />
                {t('msg.notSent')}
                <Button
                  variant="text"
                  size="sm"
                  icon="refresh"
                  onClick={() => void send(item.text, item.key)}
                >
                  {t('msg.tryAgain')}
                </Button>
                <Button
                  variant="text"
                  size="sm"
                  onClick={() => setPending((list) => list.filter((p) => p.key !== item.key))}
                >
                  {t('msg.discard')}
                </Button>
              </div>
            ) : (
              <p className="m-0 flex items-center gap-1 px-2 text-label-m text-on-surface-variant">
                <Icon name="schedule" size={14} />
                {t('msg.sending')}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className={`sticky z-10 -mx-2 mt-auto flex flex-col gap-2 px-2 pt-2 ${surface} ${pad}`}>
        {below.length > 0 && (
          <button
            type="button"
            className="cp-chip cp-state self-center bg-primary-container text-on-primary-container shadow-elevation-2"
            onClick={() => {
              const scroller = scrollerOf(root.current)
              scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' })
            }}
          >
            {t('msg.newBelow', { count: below.length })}
            <Icon name="keyboardArrowDown" size={18} />
          </button>
        )}
        {cant ? (
          <Banner tone="info" icon="info" className="items-center">
            <span className="flex flex-wrap items-center gap-x-2">{cant}</span>
          </Banner>
        ) : (
          <MessageComposer
            key={draftKey}
            draftKey={draftKey}
            name={conversation?.kind === 'self' ? t('msg.yourself') : name}
            disabledReason={online ? null : t('msg.needsConnection')}
            onSend={(text) => void send(text)}
            autoFocus={!id}
          />
        )}
      </div>

      <Modal
        open={confirm !== null}
        onClose={() => {
          setConfirm(null)
          setDeleteStep(1)
        }}
        busy={busy}
        variant="dialog"
        icon={confirm === 'delete' ? 'delete' : confirm === 'request' ? 'personAdd' : 'block'}
        iconTone={confirm === 'delete' || confirm === 'block' ? 'error' : 'primary'}
        title={
          confirm === 'delete'
            ? deleteStep === 2
              ? t('msg.deleteSure')
              : t('msg.deleteTitle')
            : confirm === 'block'
              ? t('msg.blockTitle', { name: other?.fullName ?? name })
              : confirm === 'unblock'
                ? t('msg.unblockTitle', { name: other?.fullName ?? name })
                : t('msg.requestTitle', { name: other?.fullName ?? name })
        }
        description={
          confirm === 'delete'
            ? deleteStep === 2
              ? t('msg.deleteFinal')
              : conversation?.kind === 'private'
                ? t('msg.deleteBody', { name })
                : t('msg.deleteBodyGroup')
            : confirm === 'block'
              ? t('msg.blockBody')
              : confirm === 'unblock'
                ? t('msg.unblockBody')
                : t('msg.requestBody')
        }
      >
        <ModalActions>
          <Button
            variant="text"
            data-autofocus
            disabled={busy}
            onClick={() => {
              setConfirm(null)
              setDeleteStep(1)
            }}
          >
            {t('msg.cancel')}
          </Button>
          <Button
            variant={confirm === 'delete' || confirm === 'block' ? 'danger' : 'filled'}
            loading={busy}
            onClick={() => void act()}
          >
            {confirm === 'delete'
              ? deleteStep === 1
                ? t('msg.continue')
                : t('msg.delete')
              : confirm === 'block'
                ? t('msg.block')
                : confirm === 'unblock'
                  ? t('msg.unblock')
                  : t('msg.sendRequest')}
          </Button>
        </ModalActions>
      </Modal>

      {conversation?.kind === 'group' && (
        <Modal
          open={members}
          onClose={() => setMembers(false)}
          title={t('msg.membersTitle', { count: conversation.memberCount })}
          variant="side"
        >
          <ul className="cp-list">
            {conversation.members.map((member) => (
              <li key={member.id} className="cp-item">
                <span className="cp-item-lead">
                  <ChatAvatar name={member.fullName} size={36} />
                </span>
                <span className="cp-item-body">
                  <span className="text-body-l">{member.fullName}</span>
                  {member.staffIn.length > 0 && (
                    <span className="text-body-m text-on-surface-variant">
                      {personLine(member)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {conversation.memberCount > conversation.members.length + 1 && (
            <p className="m-0 pt-3 text-body-m text-on-surface-variant">
              {t('msg.membersMore', {
                count: conversation.memberCount - conversation.members.length - 1,
              })}
            </p>
          )}
        </Modal>
      )}
    </div>
  )
}

/** One message: mine on the right, theirs on the left; the run's last one has a sharper corner. */
function Bubble({
  message,
  last,
  who,
  time,
}: {
  message: ChatMessage
  last: boolean
  who: string
  time: string
}) {
  return (
    <div
      title={time}
      className={`rounded-lg-inc px-4 py-2.5 text-body-l break-words whitespace-pre-wrap ${
        message.own
          ? `ml-12 bg-primary-container text-on-primary-container ${last ? 'rounded-br-xs' : ''}`
          : `mr-12 bg-surface-container-high ${last ? 'rounded-bl-xs' : ''}`
      }`}
    >
      <span className="sr-only">{`${who}, ${time}: `}</span>
      <Linked text={message.text} />
    </div>
  )
}
