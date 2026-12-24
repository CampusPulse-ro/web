import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import type { PostDraft } from '../../api/useCvForums'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { LinearProgress } from '../../components/LinearProgress'
import { Modal, ModalActions } from '../../components/Modal'
import { TextArea, TextField } from '../../components/TextField'
import { postOnce } from '../../api/once'
import { serverNow } from '../../api/serverTime'
import { useWaitMessage } from '../../auth/codeFlow'
import { useBytes } from '../../i18n/bytes'
import { setDraft, useDraft } from './drafts'

/** What Campus Virtual, or its rules as the API checks them, said when a post didn't go. Null: it
 * was stopped before it came to that. */
function refusalOf(error: unknown): string | null {
  if (!(error instanceof ApiError) || !error.type?.startsWith('campus-virtual-')) return null
  const body = (error.body ?? {}) as {
    detail?: string
    reasons?: string[]
    inputProblems?: { kind: string; name?: string }[]
  }
  if (body.reasons?.length) return body.reasons.join(' ')
  if (body.inputProblems?.length) return body.inputProblems.map((p) => p.name ?? p.kind).join(', ')
  return body.detail ?? null
}

/**
 * Writing a forum post (`courses-ux/07` §7.3): the text (plain: one paragraph per line), and for a
 * new discussion its subject and group, attachments within the forum's limits. **Post** asks first,
 * naming where it goes and who reads it; the post shows once the API has re-read the discussion.
 * A failure keeps the text. Drafts survive closing the panel (this page only). Offline: Post is
 * disabled, nothing is queued.
 */
export function Composer<T>({
  draftKey,
  forumName,
  mode,
  initial = '',
  subjectInitial,
  canAttach,
  maxAttachments,
  maxBytes,
  groups,
  replyingTo,
  post,
  find,
  onCancel,
  onPosted,
}: {
  draftKey: string
  forumName: string
  mode: 'discussion' | 'reply' | 'edit'
  initial?: string
  subjectInitial?: string
  canAttach: boolean
  maxAttachments: number
  maxBytes: number | null
  groups?: { id: number; name: string }[]
  replyingTo?: string
  post: (draft: PostDraft, onProgress: (share: number) => void) => Promise<T>
  /** Looks for this very post, sent `at`, on Campus Virtual: its answer never came (`postOnce`). */
  find: (draft: PostDraft, at: number) => Promise<T | null>
  onCancel?: () => void
  /** Null: it is there, but couldn't be read again. */
  onPosted: (result: T | null, draft: PostDraft) => void
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const waitMessage = useWaitMessage()
  const draft = useDraft(draftKey, initial)
  const subject = draft.subject || subjectInitial || ''
  const [group, setGroup] = useState<number | null>(groups?.[0]?.id ?? null)
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState<number | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false

  const update = (change: Partial<typeof draft>) =>
    setDraft(draftKey, { ...draft, subject, ...change })
  const tooBig = maxBytes ? draft.files.filter((file) => file.size > maxBytes) : []
  const tooMany = draft.files.length > maxAttachments
  const problem = !draft.message.trim()
    ? t('forum.writeFirst')
    : mode === 'discussion' && !subject.trim()
      ? t('forum.subjectFirst')
      : tooMany
        ? t('forum.tooManyFiles', { max: maxAttachments })
        : tooBig.length
          ? t('forum.fileTooBig', { name: tooBig[0].name, max: bytes(maxBytes ?? 0) })
          : offline
            ? t('forum.needsConnection')
            : null

  const send = async () => {
    setConfirming(false)
    setFailure(null)
    setSending(0)
    const going: PostDraft = {
      subject: mode === 'discussion' ? subject.trim() : undefined,
      // Not its first line's indentation.
      message: draft.message.replace(/^\s*\n/, '').trimEnd(),
      groupId: mode === 'discussion' ? group : null,
      files: draft.files,
    }
    const at = serverNow() ?? Date.now()
    const files = going.files.map(({ name, size, lastModified }) => [name, size, lastModified])
    try {
      const posted = await postOnce(
        draftKey,
        JSON.stringify([going.subject, going.message, going.groupId, files]),
        () => post(going, setSending),
        () => find(going, at),
      )
      if (posted.became !== 'done')
        return setFailure(
          t(
            posted.became === 'earlier'
              ? 'forum.landedBefore'
              : posted.became === 'unknown'
                ? 'forum.notKnown'
                : 'forum.failed',
          ),
        )
      setDraft(draftKey, null)
      onPosted(posted.result, going)
    } catch (error) {
      const message = refusalOf(error)
      setFailure(
        message ? t('forum.refused', { message }) : (waitMessage(error) ?? t('forum.failed')),
      )
    } finally {
      setSending(null)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {replyingTo && (
        <p className="m-0 flex items-center gap-1 text-label-m text-on-surface-variant">
          <Icon name="reply" size={16} />
          {t('forum.replyingTo', { name: replyingTo })}
        </p>
      )}
      {mode === 'discussion' && (
        <TextField
          label={t('forum.subject')}
          value={subject}
          maxLength={255}
          onChange={(event) => update({ subject: event.target.value })}
        />
      )}
      {mode === 'discussion' && groups && groups.length > 1 && (
        <label className="flex items-center gap-2 text-body-m">
          {t('forum.group')}
          <select
            className="cp-field w-auto py-2"
            value={group ?? ''}
            onChange={(event) => setGroup(Number(event.target.value))}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <TextArea
        label={
          mode === 'edit'
            ? t('forum.editLabel')
            : mode === 'discussion'
              ? t('forum.messageLabel')
              : t('forum.replyLabel')
        }
        value={draft.message}
        rows={mode === 'reply' ? 3 : 5}
        onChange={(event) => update({ message: event.target.value })}
        disabled={sending !== null}
      />
      {draft.files.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={t('forum.attachments')}>
          {draft.files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="cp-chip gap-1 pr-1">
              <Icon name="attachFile" size={16} />
              <span className="max-w-48 truncate">{file.name}</span>
              <span
                className={`text-label-m ${maxBytes && file.size > maxBytes ? 'text-error' : 'text-on-surface-variant'}`}
              >
                {bytes(file.size)}
              </span>
              <IconButton
                icon="close"
                label={t('forum.removeFile', { name: file.name })}
                className="size-7"
                onClick={() => update({ files: draft.files.filter((_, i) => i !== index) })}
              />
            </li>
          ))}
        </ul>
      )}
      {failure && (
        <Banner
          tone="error"
          role="alert"
          action={
            <Button variant="text" size="sm" icon="refresh" onClick={() => setConfirming(true)}>
              {t('forum.tryAgain')}
            </Button>
          }
        >
          {failure}
        </Banner>
      )}
      {sending !== null && draft.files.length > 0 && (
        <LinearProgress value={sending} label={t('forum.sending')} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canAttach && mode !== 'edit' && (
          <>
            <Button
              variant="text"
              icon="attachFile"
              onClick={() => picker.current?.click()}
              disabled={sending !== null}
            >
              {t('forum.attach')}
            </Button>
            <span className="text-body-s text-on-surface-variant">
              {maxBytes
                ? t('forum.limits', { count: maxAttachments, size: bytes(maxBytes) })
                : t('forum.limitsCount', { count: maxAttachments })}
            </span>
            <input
              ref={picker}
              type="file"
              multiple
              className="hidden"
              aria-label={t('forum.attach')}
              onChange={(event) => {
                update({ files: [...draft.files, ...(event.target.files ?? [])] })
                event.target.value = ''
              }}
            />
          </>
        )}
        <span className="flex-1" />
        {problem && draft.message.trim() && (
          <span className="text-body-s text-on-surface-variant">{problem}</span>
        )}
        {onCancel && (
          <Button variant="text" onClick={onCancel} disabled={sending !== null}>
            {t('forum.cancel')}
          </Button>
        )}
        <Button
          icon="send"
          loading={sending !== null}
          disabled={problem !== null}
          aria-label={
            mode === 'edit' ? t('forum.saveEdit') : t('forum.postTo', { forum: forumName })
          }
          onClick={() => setConfirming(true)}
        >
          {mode === 'edit' ? t('forum.saveEdit') : t('forum.post')}
        </Button>
      </div>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        variant="dialog"
        icon={mode === 'edit' ? 'edit' : 'forum'}
        title={
          mode === 'discussion'
            ? t('forum.confirmNew', { forum: forumName })
            : mode === 'edit'
              ? t('forum.confirmEdit')
              : t('forum.confirmReply', { forum: forumName })
        }
        description={mode === 'edit' ? t('forum.confirmEditBody') : t('forum.confirmBody')}
      >
        {mode === 'discussion' && <p className="m-0 text-title-s">{subject}</p>}
        <ModalActions>
          <Button variant="text" onClick={() => setConfirming(false)} data-autofocus>
            {t('forum.cancel')}
          </Button>
          <Button icon="send" onClick={() => void send()}>
            {mode === 'edit' ? t('forum.saveEdit') : t('forum.post')}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  )
}
