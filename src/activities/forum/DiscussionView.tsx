import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { useCvFileLinks } from '../../api/useCvCourses'
import {
  deletePost,
  editPost,
  findEdit,
  findReply,
  reloadDiscussion,
  replyIn,
  replyTo,
  useCvDiscussion,
  type PostDraft,
  type CvDiscussion,
  type CvPost,
} from '../../api/useCvForums'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { MenuButton, type MenuEntry } from '../../components/Menu'
import { Modal, ModalActions } from '../../components/Modal'
import { Reveal } from '../../components/Reveal'
import { Skeleton } from '../../components/Skeleton'
import { NothingSaved } from '../../components/LoadStates'
import { waitingOffline } from '../../api/queryState'
import { ApiError } from '../../api/client'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import { CvLink } from '../CvLink'
import { CvNotice } from '../CvNotice'
import { useSnackbar } from '../../components/snackbarContext'
import { FILE_TYPE_ICON, fileTypeOf } from '../../courses/model'
import { rememberFiles } from '../../files/meta'
import { useBytes } from '../../i18n/bytes'
import { useDateTimeFormat } from '../../i18n/format'
import { useWorkspace } from '../../workspace/context'
import { HtmlContent } from '../assign/Intro'
import { editableText, isPlainHtml } from '../plainHtml'
import { dateTimeOptions } from '../dates'
import { fileRef } from '../refs'
import { Composer } from './Composer'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')

/** A person's photo (a short-lived link) or initials. */
export function PersonMark({
  name,
  url,
  size = 32,
}: {
  name: string
  url?: string
  size?: number
}) {
  return url ? (
    <img
      src={url}
      alt=""
      className="flex-none rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full bg-surface-container-highest text-label-m text-on-surface-variant"
      style={{ width: size, height: size }}
    >
      {initials(name)}
    </span>
  )
}

/**
 * A discussion (`courses-ux/07` §7.2): its posts as articles, oldest first; replies one level in,
 * deeper ones there too with "Replying to …"; a Teacher label for the teaching staff; attachments
 * open in the file viewer; a "N new" heading before the first post that was new, scrolled to on
 * opening. Reply under a post or to the discussion, edit and delete one's own while Moodle allows.
 */
export function DiscussionView({
  id,
  onBack,
  backLabel,
  courseId,
  titleId,
}: {
  id: number
  /** Back to the list it was opened from; without one (its own panel) there is no Back. */
  onBack?: () => void
  backLabel?: string
  courseId: number | null
  /** Its title's id in a phone screen (it names the screen). */
  titleId?: string
}) {
  const { t } = useTranslation()
  const discussion = useCvDiscussion(id)
  const data = discussion.data
  // Which posts were new when it opened (reading it marks them read).
  const [firstNew, setFirstNew] = useState<number | null>(null)
  const [seen, setSeen] = useState<number | null>(null)
  if (data && seen !== data.id) {
    setSeen(data.id)
    setFirstNew(data.posts.find((post) => post.isNew)?.id ?? null)
  }
  const divider = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (firstNew !== null) divider.current?.scrollIntoView({ block: 'center' })
  }, [firstNew])

  if (waitingOffline(discussion)) return <NothingSaved />
  if (discussion.isPending)
    return (
      <div role="status" aria-label={t('forum.loadingDiscussion')} className="flex flex-col gap-2">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-28 rounded-lg-inc" />
        <Skeleton className="ml-4 h-20 rounded-lg-inc" />
      </div>
    )
  return (
    <div className="flex flex-col gap-3">
      {onBack && (
        <Button variant="text" icon="arrowBack" className="-ml-3 self-start" onClick={onBack}>
          {backLabel}
        </Button>
      )}
      <SavedDataNotice query={discussion} />
      {!data ? (
        // Gone only when Campus Virtual says so (404); anything else can be tried again (#115).
        discussion.error instanceof ApiError && discussion.error.status === 404 ? (
          <p className="m-0 text-body-l text-on-surface-variant">{t('forum.discussionGone')}</p>
        ) : (
          <CvNotice
            problem={cvProblemOf(discussion.error) ?? 'failed'}
            context="activity"
            onRetry={() => void discussion.refetch()}
            retrying={discussion.isFetching}
          />
        )
      ) : (
        <Posts
          discussion={data}
          firstNew={firstNew}
          divider={divider}
          courseId={courseId}
          titleId={titleId}
          onGone={onBack ?? (() => undefined)}
        />
      )}
    </div>
  )
}

function Posts({
  discussion,
  firstNew,
  divider,
  courseId,
  titleId,
  onGone,
}: {
  discussion: CvDiscussion
  firstNew: number | null
  divider: RefObject<HTMLHeadingElement | null>
  courseId: number | null
  titleId?: string
  onGone: () => void
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const photos = useCvFileLinks(
    discussion.posts.flatMap((post) => (post.authorPhoto ? [post.authorPhoto.fileId] : [])),
  ).data
  const byId = useMemo(
    () => new Map(discussion.posts.map((post) => [post.id, post])),
    [discussion.posts],
  )
  const first = discussion.posts[0]
  const newCount =
    firstNew === null
      ? 0
      : discussion.posts.length - discussion.posts.findIndex((post) => post.id === firstNew)
  const [replying, setReplying] = useState<number | null>(null)
  const [highlight, setHighlight] = useState<number | null>(null)
  const locked = !discussion.canReply

  /** A reply to `parentId`: what sends it, finds it when no answer came, and shows it. */
  const replyingTo = (parentId: number) => {
    const known = discussion.posts.map((post) => post.id)
    return {
      post: (draft: PostDraft, onProgress: (share: number) => void) =>
        replyTo(parentId, draft, onProgress),
      find: ({ message }: PostDraft) => findReply(discussion.id, { parentId, message, known }),
      onPosted: (fresh: CvDiscussion | null, { message }: PostDraft) => {
        if (!fresh) reloadDiscussion(discussion.id, discussion.forumCmid)
        const added = fresh && replyIn(fresh, { parentId, message, known })
        if (added) setHighlight(added.id)
        setReplying(null)
        snack(t('forum.posted'))
      },
    }
  }

  return (
    <>
      <h2
        id={titleId}
        tabIndex={titleId ? -1 : undefined}
        className="m-0 text-title-l outline-none"
      >
        {discussion.name}
      </h2>
      {discussion.mustPostToSeeReplies && (
        <p className="m-0 text-body-m text-on-surface-variant">{t('forum.qanda')}</p>
      )}
      {locked && discussion.kind !== 'news' && (
        <p className="m-0 flex items-center gap-2 text-body-m text-on-surface-variant">
          <Icon name="lock" size={18} />
          {t('forum.locked')}
        </p>
      )}
      <div className="flex flex-col gap-0.5">
        {discussion.posts.map((post, index) => {
          const parent = post.parentId ? byId.get(post.parentId) : null
          const nested = index > 0
          const deep = parent && parent.id !== first?.id
          return (
            <div key={post.id} className={nested ? 'ml-4' : ''}>
              {post.id === firstNew && (
                <h3
                  ref={divider}
                  tabIndex={-1}
                  className="my-2 flex items-center gap-3 text-label-l text-primary outline-none"
                >
                  <span className="h-px flex-1 bg-primary/40" />
                  {t('forum.newPosts', { count: newCount })}
                  <span className="h-px flex-1 bg-primary/40" />
                </h3>
              )}
              <PostCard
                post={post}
                discussion={discussion}
                photo={post.authorPhoto ? photos?.get(post.authorPhoto.fileId) : undefined}
                replyingTo={deep ? parent.authorName : null}
                courseId={courseId}
                highlighted={highlight === post.id}
                onReply={() => setReplying(replying === post.id ? null : post.id)}
                onGone={onGone}
              />
              <Reveal show={replying === post.id}>
                <div className="mt-2 rounded-lg-inc bg-surface-container-high p-3">
                  <Composer
                    draftKey={`reply:${post.id}`}
                    forumName={discussion.forumName}
                    mode="reply"
                    replyingTo={post.authorName}
                    canAttach={discussion.canAttach}
                    maxAttachments={discussion.maxAttachments}
                    maxBytes={discussion.maxBytes ?? null}
                    {...replyingTo(post.id)}
                    onCancel={() => setReplying(null)}
                  />
                </div>
              </Reveal>
            </div>
          )
        })}
      </div>
      {first && discussion.canReply && (
        <div className="mt-2 rounded-lg-inc bg-surface-container p-3">
          <Composer
            draftKey={`reply:${first.id}:end`}
            forumName={discussion.forumName}
            mode="reply"
            canAttach={discussion.canAttach}
            maxAttachments={discussion.maxAttachments}
            maxBytes={discussion.maxBytes ?? null}
            {...replyingTo(first.id)}
          />
        </div>
      )}
    </>
  )
}

function PostCard({
  post,
  discussion,
  photo,
  replyingTo,
  courseId,
  highlighted,
  onReply,
  onGone,
}: {
  post: CvPost
  discussion: CvDiscussion
  photo?: string
  replyingTo: string | null
  courseId: number | null
  highlighted: boolean
  onReply: () => void
  onGone: () => void
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const bytes = useBytes()
  const ws = useWorkspace()
  const snack = useSnackbar()
  const [editing, setEditing] = useState(false)
  const [formatted, setFormatted] = useState(false)
  const [deleting, setDeleting] = useState<0 | 1 | 2>(0)
  const [removing, setRemoving] = useState(false)
  const card = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!highlighted || !card.current) return
    card.current.scrollIntoView({ block: 'nearest' })
    card.current.animate(
      [
        { backgroundColor: 'var(--color-primary-container)' },
        { backgroundColor: 'var(--color-surface-container)' },
      ],
      { duration: 1200, easing: 'ease-out' },
    )
  }, [highlighted])

  // The editor is plain text: what it can't keep is edited on Campus Virtual.
  const edit = () => (isPlainHtml(post.html) ? setEditing(true) : setFormatted(true))
  const menu: MenuEntry[] = [
    ...(post.canEdit ? [{ label: t('forum.edit'), icon: 'edit' as const, onSelect: edit }] : []),
    ...(post.canDelete
      ? [{ label: t('forum.delete'), icon: 'delete' as const, onSelect: () => setDeleting(1) }]
      : []),
  ]
  // The question stays (Delete busy) until Campus Virtual has answered and the discussion is re-read.
  const remove = async () => {
    setRemoving(true)
    try {
      const answer = await deletePost(post.id, discussion.id, discussion.forumCmid)
      snack(t('forum.deleted'))
      if (answer?.discussionDeleted) onGone()
    } catch {
      snack(t('forum.deleteFailed'))
    } finally {
      setRemoving(false)
      setDeleting(0)
    }
  }
  const time = post.createdAt ? format.custom(Date.parse(post.createdAt), dateTimeOptions) : ''

  return (
    <article
      ref={card}
      aria-labelledby={`post-${post.id}`}
      className="flex flex-col gap-2 rounded-lg-inc bg-surface-container p-4"
    >
      <header className="flex items-center gap-3">
        <PersonMark name={post.authorName} url={photo} />
        <h3
          id={`post-${post.id}`}
          className="m-0 flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-title-s"
        >
          <span className="truncate">{post.own ? t('forum.you') : post.authorName}</span>
          {post.authorIsStaff && (
            <span className="cp-chip cp-chip--small bg-secondary-container text-on-secondary-container">
              {t('forum.teacher')}
            </span>
          )}
          <span className="text-body-s font-normal text-on-surface-variant tabular-nums">
            {time}
          </span>
          {post.isNew && <span className="sr-only">{t('course.new')}</span>}
        </h3>
        {menu.length > 0 && (
          <MenuButton label={t('forum.postMenu')} entries={menu} className="-mr-2 size-9" />
        )}
      </header>
      {replyingTo && (
        <p className="m-0 flex items-center gap-1 text-label-m text-on-surface-variant">
          <Icon name="reply" size={16} />
          {t('forum.inReplyTo', { name: replyingTo })}
        </p>
      )}
      {post.deleted ? (
        <p className="m-0 text-body-m text-on-surface-variant italic">{t('forum.postDeleted')}</p>
      ) : editing ? (
        <Composer
          draftKey={`edit:${post.id}`}
          forumName={discussion.forumName}
          mode="edit"
          initial={editableText(post.html)}
          canAttach={false}
          maxAttachments={0}
          maxBytes={null}
          post={(draft) => editPost(post.id, draft.message)}
          find={(draft) => findEdit(discussion.id, post, draft.message)}
          onPosted={(read) => {
            if (!read) reloadDiscussion(discussion.id, discussion.forumCmid)
            setEditing(false)
            snack(t('forum.edited'))
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <HtmlContent html={post.html} lines={null} className="text-body-m" />
      )}
      {post.attachments.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t('forum.attachments')}>
          {post.attachments.map((file) => {
            const type = fileTypeOf(file.name, file.mimeType)
            return (
              <li key={file.fileId}>
                <button
                  type="button"
                  className="cp-state flex w-full items-center gap-3 rounded-md bg-surface-container-high px-3 py-2 text-left"
                  data-panel-origin={fileRef(file.fileId)}
                  onClick={(event) => {
                    rememberFiles([{ ...file, courseId }])
                    ws.open(fileRef(file.fileId), event.currentTarget)
                  }}
                >
                  <Icon name={FILE_TYPE_ICON[type]} size={20} className="text-on-surface-variant" />
                  <span className="min-w-0 flex-1 truncate text-body-m">{file.name}</span>
                  {file.size !== null && (
                    <span className="text-body-s text-on-surface-variant tabular-nums">
                      {bytes(file.size)}
                    </span>
                  )}
                  <Icon name="chevronRight" size={18} className="text-on-surface-variant" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {post.canReply && !editing && (
        <Button variant="text" size="sm" icon="reply" className="-mr-2 self-end" onClick={onReply}>
          {t('forum.reply')}
        </Button>
      )}
      <Modal
        open={formatted}
        onClose={() => setFormatted(false)}
        variant="dialog"
        icon="edit"
        title={t('forum.formattedTitle')}
        description={t('forum.formattedBody')}
      >
        <ModalActions>
          <Button variant="text" onClick={() => setFormatted(false)} data-autofocus>
            {t('forum.cancel')}
          </Button>
          <CvLink href={discussion.cvUrl} variant="tonal" />
        </ModalActions>
      </Modal>
      <Modal
        open={deleting > 0}
        onClose={() => setDeleting(0)}
        busy={removing}
        variant="dialog"
        icon="delete"
        iconTone="error"
        title={deleting === 2 ? t('forum.deleteSure') : t('forum.deleteTitle')}
        description={
          deleting === 2
            ? t('forum.deleteFinal')
            : post.parentId === null
              ? t('forum.deleteDiscussionBody')
              : t('forum.deleteBody')
        }
      >
        <ModalActions>
          <Button variant="text" onClick={() => setDeleting(0)} disabled={removing} data-autofocus>
            {t('forum.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={removing}
            onClick={() => (deleting === 1 ? setDeleting(2) : void remove())}
          >
            {deleting === 1 ? t('forum.continue') : t('forum.delete')}
          </Button>
        </ModalActions>
      </Modal>
    </article>
  )
}
