import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import { useCvFileLinks } from '../../api/useCvCourses'
import {
  afterRead,
  findDiscussion,
  startDiscussion,
  useCvDiscussions,
  useCvForum,
  type CvDiscussionSummary,
} from '../../api/useCvForums'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Reveal } from '../../components/Reveal'
import { Skeleton } from '../../components/Skeleton'
import { ListRowsSkeleton, NothingSaved } from '../../components/LoadStates'
import { waitingOffline } from '../../api/queryState'
import { useSnackbar } from '../../components/snackbarContext'
import { useDueLabel } from '../../i18n/due'
import { useRelativeAgo } from './ago'
import { useMinute } from '../../i18n/format'
import { HtmlContent } from '../assign/Intro'
import { CvNotice } from '../CvNotice'
import { Composer } from './Composer'
import { DiscussionView, PersonMark } from './DiscussionView'

/** Letters only, no diacritics, lower case: "Măsurări" finds "masurari". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * A forum in its panel (`courses-ux/07` §7.1): what kind it is and what it asks (a due date, how
 * many posts, Q&A, only teachers post), its intro, New discussion when Campus Virtual allows one,
 * the discussions (pinned first, by the latest post; "N new"; 20 at a time, Show more) with a
 * search over what is loaded. A discussion opens right here.
 */
export function ForumView({ cmid, courseId }: { cmid: number; courseId: number | null }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const now = useMinute()
  const dueLabel = useDueLabel()
  const forum = useCvForum(cmid)
  const pages = useCvDiscussions(cmid)
  const [open, setOpen] = useState<number | null>(null)
  const [composing, setComposing] = useState(false)
  const [query, setQuery] = useState('')
  const discussions = useMemo(
    () => (pages.data?.pages ?? []).flatMap((page) => page.discussions),
    [pages.data],
  )
  const shown = useMemo(() => {
    const q = plain(query.trim())
    return q
      ? discussions.filter((d) => plain(`${d.name} ${d.authorName}`).includes(q))
      : discussions
  }, [discussions, query])

  if (open !== null)
    return (
      <DiscussionView
        id={open}
        courseId={forum.data?.courseId ?? courseId}
        backLabel={t('forum.back', { forum: forum.data?.name ?? t('forum.discussions') })}
        onBack={() => setOpen(null)}
      />
    )

  if (waitingOffline(forum)) return <NothingSaved />
  if (forum.isPending)
    return (
      <div role="status" aria-label={t('forum.loading')} className="flex flex-col gap-2">
        <Skeleton className="h-5 w-2/3" />
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-16 rounded-md" />
        ))}
      </div>
    )
  const data = forum.data
  if (!data) {
    const problem = cvProblemOf(forum.error)
    return problem ? (
      <CvNotice
        problem={problem}
        context="activity"
        onRetry={() => void forum.refetch()}
        retrying={forum.isFetching}
      />
    ) : (
      <p className="m-0 text-body-l text-on-surface-variant">{t('activity.notFound')}</p>
    )
  }

  const rules = [
    data.kind === 'news' ? t('forum.teachersOnly') : null,
    data.dueAt
      ? t(Date.parse(data.dueAt) < now ? 'forum.wasDue' : 'forum.dueBy', {
          when: dueLabel(Date.parse(data.dueAt), now),
        })
      : null,
    data.completion &&
    (data.completion.discussions || data.completion.replies || data.completion.posts)
      ? `${t('forum.toComplete')} ${[
          data.completion.discussions
            ? t('forum.needDiscussions', { count: data.completion.discussions })
            : null,
          data.completion.replies
            ? t('forum.needReplies', { count: data.completion.replies })
            : null,
          data.completion.posts ? t('forum.needPosts', { count: data.completion.posts }) : null,
        ]
          .filter(Boolean)
          .join(', ')}`
      : null,
    data.kind === 'qAndA' ? t('forum.qanda') : null,
    data.kind !== 'news' && !data.canStartDiscussion && !data.canReply ? t('forum.closed') : null,
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-body-m text-on-surface-variant">
        {[t(`forum.kind.${data.kind}`), data.byEmail && t('forum.byEmail')]
          .filter(Boolean)
          .join('. ')}
      </p>
      {data.introHtml && <HtmlContent html={data.introHtml} lines={4} className="text-body-m" />}
      {rules.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 rounded-lg bg-surface-container-high p-3">
          {rules.map((rule) => (
            <li key={rule} className="flex items-start gap-2 text-body-m">
              <Icon name="info" size={18} className="mt-0.5 flex-none text-on-surface-variant" />
              {rule}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {data.canStartDiscussion && !composing && (
          <Button variant="tonal" icon="add" onClick={() => setComposing(true)}>
            {t('forum.newDiscussion')}
          </Button>
        )}
        <span className="flex-1" />
        {discussions.length > 5 && (
          <label className="cp-search flex h-10 items-center gap-2 rounded-full bg-surface-container-high px-3">
            <Icon name="search" size={18} className="text-on-surface-variant" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('forum.search')}
              aria-label={t('forum.search')}
              className="w-40 bg-transparent text-body-m outline-none"
            />
          </label>
        )}
      </div>
      <Reveal show={composing}>
        <div className="rounded-lg-inc bg-surface-container-high p-3">
          <Composer
            draftKey={`discussion:${cmid}`}
            forumName={data.name}
            mode="discussion"
            canAttach={data.canAttach}
            maxAttachments={data.maxAttachments}
            maxBytes={data.maxBytes ?? null}
            groups={data.groups}
            post={(draft, progress) => startDiscussion(cmid, draft, progress)}
            find={(draft, at) => findDiscussion(cmid, draft, at)}
            onPosted={(discussion) => {
              setComposing(false)
              snack(t('forum.started'))
              // Null: it is there, and the list is loaded again to show it.
              if (discussion) setOpen(discussion.id)
              else afterRead(cmid)
            }}
            onCancel={() => setComposing(false)}
          />
        </div>
      </Reveal>
      {waitingOffline(pages) ? (
        <NothingSaved />
      ) : pages.isPending ? (
        <ListRowsSkeleton label={t('forum.loadingDiscussions')} rows={5} height="h-16" />
      ) : pages.isError && !pages.data ? (
        // Not "No discussions yet": they couldn't be read (#115).
        <CvNotice
          problem={cvProblemOf(pages.error) ?? 'failed'}
          context="activity"
          onRetry={() => void pages.refetch()}
          retrying={pages.isFetching}
        />
      ) : shown.length === 0 ? (
        <p className="m-0 text-body-l text-on-surface-variant">
          {query ? t('forum.noMatch', { q: query }) : t('forum.empty')}
        </p>
      ) : (
        <>
          <SavedDataNotice query={pages} />
          <DiscussionList discussions={shown} onOpen={setOpen} />
        </>
      )}
      {pages.hasNextPage && !query && (
        <Button
          variant="text"
          className="self-start"
          loading={pages.isFetchingNextPage}
          onClick={() => void pages.fetchNextPage()}
        >
          {t('forum.showMore')}
        </Button>
      )}
    </div>
  )
}

function DiscussionList({
  discussions,
  onOpen,
}: {
  discussions: CvDiscussionSummary[]
  onOpen: (id: number) => void
}) {
  const { t } = useTranslation()
  const now = useMinute()
  const relative = useRelativeAgo()
  const photos = useCvFileLinks(
    discussions.flatMap((d) => (d.authorPhoto ? [d.authorPhoto.fileId] : [])),
  ).data
  return (
    <ul className="cp-list">
      {discussions.map((d) => {
        const fresh = d.unread ?? (d.isNew ? 1 : 0)
        const last = d.modifiedAt ?? d.createdAt
        const when = last ? relative(Date.parse(last), now) : ''
        const line = d.replies
          ? t('forum.row', { author: d.authorName, count: d.replies, when })
          : t('forum.rowQuiet', { author: d.authorName, when })
        return (
          <li key={d.id}>
            <button
              type="button"
              className="cp-item cp-item--three cp-state w-full text-left"
              aria-label={[
                d.name,
                line,
                fresh ? t('forum.new', { count: fresh }) : null,
                d.pinned ? t('forum.pinned') : null,
              ]
                .filter(Boolean)
                .join(', ')}
              onClick={() => onOpen(d.id)}
            >
              <span className="cp-item-lead" aria-hidden="true">
                <PersonMark
                  name={d.authorName}
                  url={d.authorPhoto ? photos?.get(d.authorPhoto.fileId) : undefined}
                  size={36}
                />
              </span>
              <span className="cp-item-body" aria-hidden="true">
                <span
                  className={`flex items-center gap-1.5 text-body-l ${fresh ? 'font-semibold' : ''}`}
                >
                  {d.pinned && <Icon name="pushPin" size={16} className="flex-none text-primary" />}
                  {d.locked && (
                    <Icon name="lock" size={16} className="flex-none text-on-surface-variant" />
                  )}
                  <span className="line-clamp-2">{d.name}</span>
                </span>
                <span className="flex items-center gap-1 text-body-m text-on-surface-variant">
                  <span className="truncate">{line}</span>
                  {d.hasAttachments && <Icon name="attachFile" size={16} className="flex-none" />}
                </span>
              </span>
              {fresh > 0 && (
                <span className="cp-item-trail" aria-hidden="true">
                  <span className="cp-chip cp-chip--small bg-primary-container text-on-primary-container tabular-nums">
                    {t('forum.new', { count: fresh })}
                  </span>
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
