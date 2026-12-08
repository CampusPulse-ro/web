import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePeople, type ChatPerson } from '../api/useCvChat'
import { useCvFileLinks } from '../api/useCvCourses'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { LoadError, ListRowsSkeleton, NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { ChatAvatar } from './ChatAvatar'
import { usePersonLine } from './model'

/**
 * New conversation (`courses-ux/08` §8.6): a search over the people who share a course with the
 * student (site-wide messaging is off at UPT), teaching staff first, then students; each says
 * whether Campus Virtual takes a message to them. Picking one opens the conversation.
 */
export function PeoplePicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean
  onClose: () => void
  onPick: (person: ChatPerson) => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const q = useDeferredValue(query)
  const people = usePeople(q)
  const line = usePersonLine()
  const list = people.data ?? []
  const photos = useCvFileLinks(list.flatMap((p) => (p.photo ? [p.photo.fileId] : []))).data
  const staff = list.filter((p) => p.staffIn.length > 0)
  const students = list.filter((p) => p.staffIn.length === 0)

  const group = (title: string, items: ChatPerson[]) =>
    items.length > 0 && (
      <section aria-label={title}>
        <h3 className="cp-section-title">{title}</h3>
        <ul className="cp-list">
          {items.map((person) => {
            const reach = person.blocked
              ? t('msg.pick.blocked')
              : person.requiresContact && !person.isContact
                ? t('msg.pick.contactsOnly')
                : !person.canMessage
                  ? t('msg.pick.cant')
                  : null
            return (
              <li key={person.id}>
                <button
                  type="button"
                  className="cp-item cp-state w-full text-left"
                  onClick={() => onPick(person)}
                >
                  <span className="cp-item-lead">
                    <ChatAvatar
                      name={person.fullName}
                      url={person.photo ? photos?.get(person.photo.fileId) : undefined}
                      online={person.online === true}
                    />
                  </span>
                  <span className="cp-item-body">
                    <span className="text-body-l">{person.fullName}</span>
                    {(line(person) || person.online) && (
                      <span className="text-body-m text-on-surface-variant">
                        {[line(person), person.online ? t('person.online') : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                    {reach && <span className="text-body-s text-on-surface-variant">{reach}</span>}
                  </span>
                  <span className="cp-item-trail">
                    <Icon name="chevronRight" className="text-on-surface-variant" />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    )

  return (
    <Modal open={open} onClose={onClose} title={t('msg.pick.title')} variant="side">
      <div className="flex flex-col gap-4">
        <label className="cp-search flex h-12 items-center gap-2 rounded-full bg-surface-container-high px-4">
          <Icon name="search" size={20} className="text-on-surface-variant" />
          <input
            type="search"
            data-autofocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('msg.pick.search')}
            aria-label={t('msg.pick.search')}
            className="min-w-0 flex-1 bg-transparent text-body-l outline-none"
          />
        </label>
        {q.trim().length < 2 ? (
          <p className="m-0 text-body-m text-on-surface-variant">{t('msg.pick.hint')}</p>
        ) : waitingOffline(people) ? (
          <NothingSaved />
        ) : people.isPending ? (
          <ListRowsSkeleton label={t('msg.pick.loading')} height="h-16" />
        ) : people.isError ? (
          <LoadError onRetry={() => void people.refetch()} retrying={people.isFetching}>
            {t('msg.pick.failed')}
          </LoadError>
        ) : list.length === 0 ? (
          <p className="m-0 text-body-m text-on-surface-variant">{t('msg.pick.none', { q })}</p>
        ) : (
          <>
            {group(t('msg.pick.staff'), staff)}
            {group(t('msg.pick.students'), students)}
          </>
        )}
      </div>
    </Modal>
  )
}
