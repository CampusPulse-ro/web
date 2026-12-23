import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { postOnce } from '../../api/once'
import { useWaitMessage } from '../../auth/codeFlow'
import { useCvAssignment } from '../../api/useCampusVirtualActivities'
import {
  addComment,
  deleteComment,
  findComment,
  reloadComments,
  useCvComments,
  type CvComment,
} from '../../api/useCvForums'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { MenuButton } from '../../components/Menu'
import { Modal, ModalActions } from '../../components/Modal'
import { useSnackbar } from '../../components/snackbarContext'
import { TextArea } from '../../components/TextField'
import { useMinute } from '../../i18n/format'
import { useRelativeAgo } from '../forum/ago'
import { PersonMark } from '../forum/DiscussionView'
import { htmlToText } from '../htmlText'

/** Drafts kept while the page is open (closing the panel keeps them), by assignment. */
const drafts = new Map<number, string>()

/** What Campus Virtual (or the API) said when a comment didn't go. */
function refusalOf(error: unknown): string | null {
  // Its own words only: what stopped it before it came to Campus Virtual isn't its refusal.
  if (!(error instanceof ApiError) || !error.type?.startsWith('campus-virtual-')) return null
  const body = (error.body ?? {}) as { detail?: string; reasons?: string[] }
  return body.reasons?.length ? body.reasons.join(' ') : (body.detail ?? null)
}

/** The comments of an assignment's panel, once its rules (its id) are known. */
export function SubmissionComments({
  courseId,
  cmid,
  course,
}: {
  courseId: number | null
  cmid: number
  course: string
}) {
  // After the submission's own read: Campus Virtual only makes the submission (which comments
  // hang on) when its status is first read, so an earlier ask says comments aren't available.
  const { rules, detail } = useCvAssignment(courseId, cmid)
  if (!rules || !detail) return null
  const readers = !rules.groupWork
    ? 'teacher'
    : detail.submission.group?.isDefault
      ? 'sharers'
      : 'group'
  return (
    <Comments courseId={rules.courseId} assignmentId={rules.id} course={course} readers={readers} />
  )
}

/**
 * Comments to the teacher under a submission (spec 05 §5.10): the thread, oldest first, as plain
 * text; a text area and a Send that says where it goes (no dialog: the button is the
 * confirmation). The comment shows once the API confirms; a failure keeps the text with Try again.
 * One's own comment can be deleted from its menu, after a question.
 */
export function Comments({
  courseId,
  assignmentId,
  course,
  readers,
}: {
  courseId: number
  assignmentId: number
  /** The course's short name, for Send's accessible name. */
  course: string
  /** Who reads them beside the student. On a group assignment they hang on the shared submission:
   * everyone who shares it reads them all, also those written before. */
  readers: 'teacher' | 'group' | 'sharers'
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  const now = useMinute()
  const ago = useRelativeAgo()
  const comments = useCvComments(courseId, assignmentId)
  const [text, setText] = useState(() => drafts.get(assignmentId) ?? '')
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<CvComment | null>(null)
  const [busyDelete, setBusyDelete] = useState(false)
  const data = comments.data
  if (!data || !data.available || (data.comments.length === 0 && !data.canPost)) return null
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false

  const write = (value: string) => {
    setText(value)
    if (value) drafts.set(assignmentId, value)
    else drafts.delete(assignmentId)
  }

  const send = async () => {
    setSending(true)
    setFailure(null)
    const going = text.trim()
    const known = data.comments.map((comment) => comment.id)
    try {
      const posted = await postOnce(
        `comment:${assignmentId}`,
        going,
        () => addComment(courseId, assignmentId, going),
        () => findComment(courseId, assignmentId, going, known),
      )
      const { became } = posted
      if (became === 'done') {
        write('')
        if (!posted.result) reloadComments(courseId, assignmentId)
      } else
        setFailure(
          t(
            became === 'earlier'
              ? 'comments.landedBefore'
              : became === 'unknown'
                ? 'comments.notKnown'
                : 'comments.failed',
          ),
        )
    } catch (error) {
      const message = refusalOf(error)
      setFailure(
        message ? t('comments.refused', { message }) : (waitMessage(error) ?? t('comments.failed')),
      )
    } finally {
      setSending(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusyDelete(true)
    try {
      await deleteComment(courseId, assignmentId, deleting.id)
      snack(t('comments.deleted'))
    } catch {
      snack(t('comments.deleteFailed'))
    } finally {
      setBusyDelete(false)
      setDeleting(null)
    }
  }

  return (
    <section aria-labelledby={`comments-${assignmentId}`} className="flex flex-col gap-2">
      <h3 id={`comments-${assignmentId}`} className="m-0 text-title-m">
        {readers === 'teacher' ? t('comments.title') : t('comments.titleGroup')}
      </h3>
      {data.comments.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {data.comments.map((comment) => (
            <li
              key={comment.id}
              className={`flex gap-3 rounded-lg-inc p-3 ${
                comment.own ? 'bg-surface-container-high' : 'bg-surface-container'
              }`}
            >
              <PersonMark name={comment.authorName} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-title-s">
                  {comment.own ? t('forum.you') : comment.authorName}
                  {comment.createdAt && (
                    <span className="text-body-s font-normal text-on-surface-variant tabular-nums">
                      {ago(Date.parse(comment.createdAt), now)}
                    </span>
                  )}
                </p>
                <p className="m-0 text-body-m break-words whitespace-pre-line">
                  {htmlToText(comment.html)}
                </p>
              </div>
              {comment.canDelete && (
                <MenuButton
                  label={t('comments.menu')}
                  className="-my-1 -mr-1 size-9"
                  entries={[
                    {
                      label: t('comments.delete'),
                      icon: 'delete',
                      onSelect: () => setDeleting(comment),
                    },
                  ]}
                />
              )}
            </li>
          ))}
        </ol>
      )}
      {data.canPost && (
        <div className="flex flex-col gap-2 rounded-lg-inc bg-surface-container p-3">
          <p className="m-0 text-body-m text-on-surface-variant">
            {readers === 'teacher'
              ? t('comments.who')
              : readers === 'group'
                ? t('comments.whoGroup')
                : t('comments.whoShared')}
          </p>
          <TextArea
            label={t('comments.write')}
            value={text}
            rows={2}
            disabled={sending}
            onChange={(event) => write(event.target.value)}
          />
          {failure && (
            <Banner
              tone="error"
              role="alert"
              action={
                <Button variant="text" size="sm" icon="refresh" onClick={() => void send()}>
                  {t('comments.tryAgain')}
                </Button>
              }
            >
              {failure}
            </Banner>
          )}
          <div className="flex items-center justify-end gap-2">
            {offline && (
              <span className="text-body-s text-on-surface-variant">
                {t('comments.needsConnection')}
              </span>
            )}
            <Button
              icon="send"
              loading={sending}
              disabled={!text.trim() || offline}
              aria-label={
                readers === 'teacher'
                  ? t('comments.sendTo', { course })
                  : t('comments.sendToGroup', { course })
              }
              onClick={() => void send()}
            >
              {sending ? t('comments.sending') : t('comments.send')}
            </Button>
          </div>
        </div>
      )}
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        busy={busyDelete}
        variant="dialog"
        icon="delete"
        iconTone="error"
        title={t('comments.deleteTitle')}
        description={
          readers === 'teacher' ? t('comments.deleteBody') : t('comments.deleteBodyGroup')
        }
      >
        {deleting && (
          <p className="m-0 line-clamp-4 rounded-md bg-surface-container-high p-3 text-body-m whitespace-pre-line">
            {htmlToText(deleting.html)}
          </p>
        )}
        <ModalActions>
          <Button variant="text" data-autofocus onClick={() => setDeleting(null)}>
            {t('comments.cancel')}
          </Button>
          <Button variant="danger" icon="delete" loading={busyDelete} onClick={() => void remove()}>
            {t('comments.delete')}
          </Button>
        </ModalActions>
      </Modal>
    </section>
  )
}
