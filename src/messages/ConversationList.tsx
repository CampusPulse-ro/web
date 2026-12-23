import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dmRef, type PanelRef } from '../activities/refs'
import { CvNotice } from '../activities/CvNotice'
import { cvProblemOf } from '../api/useCampusVirtualActivities'
import {
  answerContactRequest,
  useContactRequests,
  useConversations,
  usePeople,
  type ChatConversation,
  type ConversationFilter,
} from '../api/useCvChat'
import { useCvFileLinks } from '../api/useCvCourses'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { Modal, ModalActions } from '../components/Modal'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Segmented } from '../components/Segmented'
import { ListRowsSkeleton, NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { useSnackbar } from '../components/snackbarContext'
import { useMinute } from '../i18n/format'
import { ChatAvatar } from './ChatAvatar'
import { refOfConversation } from './identity'
import { otherOf, useContextLine, useConversationName, usePersonLine, useRowTime } from './model'
import { useNotSent } from './outbox'

/** Letters only, no diacritics, lower case: "Ionescu" finds "ionescu". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * The Messages list (`courses-ux/08` §8.2): search (people, and the loaded conversations), All /
 * Unread / Starred, then Contact requests (when there are some), Starred (notes to self first),
 * Teaching staff, Groups and Others. A row says who, who they are to the student, the last
 * message ("You: " for the student's own), when, how many unread, and muted.
 */
export function ConversationList({
  selected,
  onOpen,
  onNew,
}: {
  selected: PanelRef | null
  onOpen: (ref: PanelRef, from: HTMLElement) => void
  onNew: () => void
}) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<ConversationFilter>('all')
  const [query, setQuery] = useState('')
  const pages = useConversations(filter)
  const requests = useContactRequests()
  const people = usePeople(query)
  const nameOf = useConversationName()
  const conversations = useMemo(
    () => (pages.data?.pages ?? []).flatMap((page) => page.conversations),
    [pages.data],
  )
  const q = plain(query.trim())
  const shown = q
    ? conversations.filter((c) => plain(`${nameOf(c)} ${c.lastMessage?.text ?? ''}`).includes(q))
    : conversations
  const counts = pages.data?.pages[0]?.unread
  // Campus Virtual counts a starred conversation as starred alone, whatever else it is.
  const unreadCount = counts ? counts.starred + counts.private + counts.group + counts.self : 0
  const problem = cvProblemOf(pages.error)

  const sections: { key: string; title: string; items: ChatConversation[] }[] =
    filter === 'all' && !q
      ? [
          {
            key: 'starred',
            title: t('msg.section.starred'),
            items: shown
              .filter((c) => c.starred)
              .sort((a, b) => Number(b.kind === 'self') - Number(a.kind === 'self')),
          },
          {
            key: 'staff',
            title: t('msg.section.staff'),
            items: shown.filter((c) => !c.starred && (otherOf(c)?.staffIn.length ?? 0) > 0),
          },
          {
            key: 'groups',
            title: t('msg.section.groups'),
            items: shown.filter((c) => !c.starred && c.kind === 'group'),
          },
          {
            key: 'others',
            title: t('msg.section.others'),
            items: shown.filter(
              (c) =>
                !c.starred &&
                c.kind !== 'group' &&
                (c.kind === 'self' || (otherOf(c)?.staffIn.length ?? 0) === 0),
            ),
          },
        ]
      : [{ key: 'all', title: '', items: shown }]

  const known = new Set(
    conversations.flatMap((c) => {
      const other = otherOf(c)
      return other ? [other.id] : []
    }),
  )
  const found = (people.data ?? []).filter((person) => !known.has(person.id)).slice(0, 8)

  return (
    <div className="flex flex-col gap-3">
      <label className="cp-search flex h-12 items-center gap-2 rounded-full bg-surface-container-high px-4">
        <Icon name="search" size={20} className="text-on-surface-variant" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('msg.search')}
          aria-label={t('msg.search')}
          className="min-w-0 flex-1 bg-transparent text-body-l outline-none"
        />
      </label>
      <Segmented
        label={t('msg.filter.label')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: t('msg.filter.all') },
          {
            value: 'unread',
            label: unreadCount
              ? t('msg.filter.unreadCount', { count: unreadCount })
              : t('msg.filter.unread'),
          },
          { value: 'starred', label: t('msg.filter.starred') },
        ]}
      />
      {problem ? (
        <CvNotice
          problem={problem}
          context="messages"
          savedAt={pages.data ? pages.dataUpdatedAt : null}
          onRetry={() => void pages.refetch()}
          retrying={pages.isFetching}
        />
      ) : (
        <SavedDataNotice query={pages} />
      )}
      {filter === 'all' && !q && (requests.data?.length ?? 0) > 0 && (
        <Requests requests={requests.data ?? []} />
      )}
      {problem && !pages.data ? null : waitingOffline(pages) ? (
        <NothingSaved />
      ) : pages.isPending ? (
        <ListRowsSkeleton label={t('msg.loading')} rows={5} />
      ) : conversations.length === 0 && !q ? (
        filter === 'all' ? (
          <EmptyState
            icon="chat"
            title={t('msg.empty.title')}
            action={
              <Button icon="editSquare" onClick={onNew}>
                {t('msg.new')}
              </Button>
            }
          >
            {t('msg.empty.body')}
          </EmptyState>
        ) : (
          <p className="m-0 py-6 text-center text-body-l text-on-surface-variant">
            {filter === 'unread' ? t('msg.noneUnread') : t('msg.noneStarred')}
          </p>
        )
      ) : (
        sections
          .filter((section) => section.items.length > 0)
          .map((section) => (
            <section key={section.key} aria-label={section.title || t('msg.title')}>
              {section.title && <h2 className="cp-section-title">{section.title}</h2>}
              <Rows items={section.items} selected={selected} onOpen={onOpen} />
            </section>
          ))
      )}
      {q && shown.length === 0 && found.length === 0 && !people.isFetching && (
        <p className="m-0 text-body-m text-on-surface-variant">{t('msg.noMatch', { q: query })}</p>
      )}
      {found.length > 0 && (
        <section aria-label={t('msg.section.people')}>
          <h2 className="cp-section-title">{t('msg.section.people')}</h2>
          <PeopleRows people={found} onOpen={onOpen} />
        </section>
      )}
      {pages.hasNextPage && !q && (
        <Button
          variant="text"
          className="self-start"
          loading={pages.isFetchingNextPage}
          onClick={() => void pages.fetchNextPage()}
        >
          {t('msg.showMore')}
        </Button>
      )}
    </div>
  )
}

function Rows({
  items,
  selected,
  onOpen,
}: {
  items: ChatConversation[]
  selected: PanelRef | null
  onOpen: (ref: PanelRef, from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const now = useMinute()
  const nameOf = useConversationName()
  const contextOf = useContextLine()
  const rowTime = useRowTime()
  const waiting = useNotSent()
  const photos = useCvFileLinks(
    items.flatMap((c) => {
      const id = c.photo?.fileId ?? otherOf(c)?.photo?.fileId
      return id ? [id] : []
    }),
  ).data
  return (
    <ul className="cp-list">
      {items.map((c) => {
        const ref = refOfConversation(c)
        const other = otherOf(c)
        const photoId = c.photo?.fileId ?? other?.photo?.fileId
        const unsent = waiting[ref]
        const lastText = unsent
          ? t('msg.notSentRow', { text: unsent })
          : c.lastMessage
            ? c.lastMessage.own
              ? t('msg.youPrefix', { text: c.lastMessage.text })
              : c.lastMessage.text
            : t('msg.noMessages')
        const at = c.lastMessage?.sentAt ? Date.parse(c.lastMessage.sentAt) : null
        const context = contextOf(c)
        const name = nameOf(c)
        return (
          <li key={c.id}>
            <button
              type="button"
              data-panel-origin={ref}
              aria-current={selected === ref ? 'true' : undefined}
              aria-label={[
                name,
                context,
                other?.online ? t('person.online') : null,
                c.unread ? t('msg.unreadCount', { count: c.unread }) : null,
                c.muted ? t('msg.mutedShort') : null,
                lastText,
                at ? rowTime(at, now) : null,
              ]
                .filter(Boolean)
                .join(', ')}
              className={`cp-item cp-item--three cp-state w-full text-left ${
                selected === ref ? 'cp-item--selected' : ''
              }`}
              onClick={(event) => onOpen(ref, event.currentTarget)}
            >
              <span className="cp-item-lead" aria-hidden="true">
                <ChatAvatar
                  name={name}
                  url={photoId ? photos?.get(photoId) : undefined}
                  group={c.kind === 'group'}
                  self={c.kind === 'self'}
                  online={other?.online === true}
                />
              </span>
              <span className="cp-item-body" aria-hidden="true">
                <span className={`truncate text-body-l ${c.unread ? 'font-semibold' : ''}`}>
                  {name}
                </span>
                {context && c.kind !== 'self' && (
                  <span className="truncate text-body-s text-on-surface-variant">{context}</span>
                )}
                <span
                  className={`truncate text-body-m ${unsent ? 'text-error' : c.unread ? 'text-on-surface' : 'text-on-surface-variant'}`}
                >
                  {lastText}
                </span>
              </span>
              <span className="cp-item-trail gap-1" aria-hidden="true">
                {at && (
                  <span className="text-label-m text-on-surface-variant tabular-nums">
                    {rowTime(at, now)}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  {c.muted && (
                    <Icon name="notificationsOff" size={16} className="text-on-surface-variant" />
                  )}
                  {c.unread > 0 && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-label-m text-on-primary tabular-nums">
                      {c.unread}
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function PeopleRows({
  people,
  onOpen,
}: {
  people: NonNullable<ReturnType<typeof usePeople>['data']>
  onOpen: (ref: PanelRef, from: HTMLElement) => void
}) {
  const line = usePersonLine()
  const photos = useCvFileLinks(people.flatMap((p) => (p.photo ? [p.photo.fileId] : []))).data
  return (
    <ul className="cp-list">
      {people.map((person) => (
        <li key={person.id}>
          <button
            type="button"
            data-panel-origin={dmRef(person.id)}
            className="cp-item cp-state w-full text-left"
            onClick={(event) => onOpen(dmRef(person.id), event.currentTarget)}
          >
            <span className="cp-item-lead">
              <ChatAvatar
                name={person.fullName}
                url={person.photo ? photos?.get(person.photo.fileId) : undefined}
              />
            </span>
            <span className="cp-item-body">
              <span className="text-body-l">{person.fullName}</span>
              {line(person) && (
                <span className="text-body-m text-on-surface-variant">{line(person)}</span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Contact requests: Accept is named (no question), Decline asks (they aren't told). */
function Requests({
  requests,
}: {
  requests: NonNullable<ReturnType<typeof useContactRequests>['data']>
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const [declining, setDeclining] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const answer = async (id: string, name: string, accept: boolean) => {
    setBusy(id)
    try {
      await answerContactRequest(id, accept)
      snack(accept ? t('msg.request.accepted', { name }) : t('msg.request.declined'))
    } catch {
      snack(t('msg.failed'))
    } finally {
      setBusy(null)
      setDeclining(null)
    }
  }
  return (
    <section aria-label={t('msg.section.requests')}>
      <h2 className="cp-section-title">{t('msg.section.requests')}</h2>
      <ul className="cp-list">
        {requests.map((request) => (
          <li key={request.from.id} className="cp-item cp-item--three items-start py-3">
            <span className="cp-item-lead">
              <ChatAvatar name={request.from.fullName} />
            </span>
            <span className="cp-item-body gap-2">
              <span className="text-body-l">
                {t('msg.request.wants', { name: request.from.fullName })}
              </span>
              <span className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  loading={busy === request.from.id}
                  aria-label={t('msg.request.acceptNamed', { name: request.from.fullName })}
                  onClick={() => void answer(request.from.id, request.from.fullName, true)}
                >
                  {t('msg.request.accept')}
                </Button>
                <Button
                  size="sm"
                  variant="text"
                  disabled={busy === request.from.id}
                  onClick={() => setDeclining({ id: request.from.id, name: request.from.fullName })}
                >
                  {t('msg.request.decline')}
                </Button>
              </span>
            </span>
          </li>
        ))}
      </ul>
      <Modal
        open={declining !== null}
        onClose={() => setDeclining(null)}
        busy={busy !== null}
        variant="dialog"
        icon="block"
        title={t('msg.request.declineTitle', { name: declining?.name ?? '' })}
        description={t('msg.request.declineBody')}
      >
        <ModalActions>
          <Button variant="text" data-autofocus onClick={() => setDeclining(null)}>
            {t('msg.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy !== null}
            onClick={() => declining && void answer(declining.id, declining.name, false)}
          >
            {t('msg.request.decline')}
          </Button>
        </ModalActions>
      </Modal>
    </section>
  )
}
