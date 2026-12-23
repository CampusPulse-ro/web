import { AnimatePresence, m } from 'motion/react'
import { onlineManager } from '@tanstack/react-query'
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { queryClient } from '../../api/queryClient'
import {
  cvAssignmentKey,
  cvProblemOf,
  useCvAssignment,
  type CvAssignmentDetail,
} from '../../api/useCampusVirtualActivities'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Skeleton } from '../../components/Skeleton'
import { NothingSaved } from '../../components/LoadStates'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { waitingOffline } from '../../api/queryState'
import { TextArea } from '../../components/TextField'
import { useSaidNearLimit } from '../../components/useSaid'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { useMedia } from '../../design/media'
import { springs } from '../../design/motion'
import { useBytes } from '../../i18n/bytes'
import { useDateTimeFormat, useMinute } from '../../i18n/format'
import type { Frame } from '../ActivityView'
import { CvLink } from '../CvLink'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'
import type { PanelInfo } from '../info'
import {
  changeableUntil,
  countWords,
  fileProblems,
  handInWindow,
  setProblems,
  type SetProblem,
} from './checks'
import { conversionEndOf, convertOnServer, type ConversionStatus } from '../../files/preview'
import { convert, SymbolsMissingError } from './convert'
import { FILE_ICON, kindOfFile } from './files'
import { HandInDialog, type HandInMode } from './HandInDialog'
import { orderMatters, setOffers, type Offer } from './offers'
import { Receipt } from './Receipt'
import { useCopyReceipt } from './receiptText'
import {
  arrivedAfterAll,
  dismissSending,
  handIn,
  readWritten,
  savedHashes,
  stopSending,
  submitForGrading,
  useSending,
  type Failure,
} from './send'
import { GroupWork } from './GroupWork'
import { SendSteps } from './SendSteps'
import { StagedList } from './StagedList'
import { useTypesText } from './text'
import { TextElsewhere } from './TextElsewhere'
import { staging, useStage } from './staging'

type CvInfo = Extract<PanelInfo, { kind: 'cv' }>

/** "Pasted image 14-32.png": a pasted file without a name of its own. */
function pastedName(file: File): string {
  const time = new Date().toTimeString().slice(0, 5).replace(':', '-')
  const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'bin'
  return `Pasted image ${time}.${ext}`
}

/**
 * The submission card of an assignment (spec 05): where it stands, the limits up front, our own
 * staging area (Add files, drop anywhere on the panel, paste; each file checked at once, with the
 * offer that would fix it), the online text and the statement, "saving is submitting" before the
 * button, then the confirmation that names what changes, the sending steps and the receipt from
 * Campus Virtual's re-read. Nothing goes to Campus Virtual before the student confirms.
 */
export function SubmissionCard({ info, frame }: { info: CvInfo; frame: Frame }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const bytes = useBytes()
  const typesText = useTypesText()
  const now = useMinute()
  // Touch screens (and the phone's screen frame) get Add files and Take a photo, no drop zone.
  const coarse = useMedia('(pointer: coarse)')
  const touch = coarse || frame === 'screen'
  const cmid = info.cmid
  const assignment = useCvAssignment(info.course?.id ?? null, cmid)
  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  )
  const stage = useStage(cmid)
  const sending = useSending(cmid)
  const [confirm, setConfirm] = useState<HandInMode | null>(null)
  /** Reading the submission again, to ask with what is there now. */
  const [checking, setChecking] = useState<HandInMode | null>(null)
  /** That read found another version than the page showed. */
  const [newer, setNewer] = useState(false)
  /** Where CampusPulse's converter is with the row it was given (queued with its place, converting). */
  const [serverWait, setServerWait] = useState<ConversionStatus | null>(null)
  const [said, setSaid] = useState('')
  const root = useRef<HTMLElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const [dropRect, setDropRect] = useState<DOMRect | null>(null)
  const describedBy = useId()
  const copyReceipt = useCopyReceipt()
  const announce = useCallback((text: string) => {
    setSaid('')
    window.requestAnimationFrame(() => setSaid(text))
  }, [])

  const { rules, detail } = assignment
  const busy =
    sending.phase === 'uploading' || sending.phase === 'handing' || sending.phase === 'checking'
  const canStage = !!detail?.actions.edit && !!rules?.files && !rules.files.unknownTypes && !busy

  // Drop anywhere on the panel (or the pane), and paste while focus is in it.
  useEffect(() => {
    const frameElement =
      root.current?.closest<HTMLElement>('[data-panel], [data-activity-frame]') ?? root.current
    if (!frameElement || !canStage) return
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDropRect(frameElement.getBoundingClientRect())
    }
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault()
    }
    const onLeave = (event: DragEvent) => {
      if (!frameElement.contains(event.relatedTarget as Node | null)) setDropRect(null)
    }
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDropRect(null)
      const dropped = [...(event.dataTransfer?.files ?? [])]
      staging.add(cmid, dropped)
      if (dropped.length) announce(t('assign.added', { count: dropped.length }))
    }
    const onPaste = (event: ClipboardEvent) => {
      const pasted = [...(event.clipboardData?.files ?? [])]
      if (pasted.length === 0) return
      event.preventDefault()
      staging.add(
        cmid,
        pasted.map((file) =>
          file.name && file.name !== 'image.png'
            ? file
            : new File([file], pastedName(file), { type: file.type, lastModified: Date.now() }),
        ),
      )
      announce(t('assign.added', { count: pasted.length }))
    }
    frameElement.addEventListener('dragenter', onEnter)
    frameElement.addEventListener('dragover', onOver)
    frameElement.addEventListener('dragleave', onLeave)
    frameElement.addEventListener('drop', onDrop)
    frameElement.addEventListener('paste', onPaste)
    return () => {
      frameElement.removeEventListener('dragenter', onEnter)
      frameElement.removeEventListener('dragover', onOver)
      frameElement.removeEventListener('dragleave', onLeave)
      frameElement.removeEventListener('drop', onDrop)
      frameElement.removeEventListener('paste', onPaste)
    }
  }, [announce, canStage, cmid, t])

  if (waitingOffline(assignment)) return <NothingSaved />
  if (assignment.isPending)
    return (
      <div role="status" aria-label={t('assign.loading')}>
        <Skeleton className="h-40 rounded-xl" />
      </div>
    )
  if (!rules || !detail) {
    const problem = cvProblemOf(assignment.error)
    if (problem)
      return (
        <CvNotice
          problem={problem}
          context="activity"
          onRetry={() => void assignment.refetch()}
          retrying={assignment.isFetching}
        />
      )
    return (
      <p className="m-0 text-body-m text-on-surface-variant">
        {assignment.missing ? t('assign.notListed') : t('activity.notFound')}
      </p>
    )
  }

  const { submission, actions } = detail
  // Not in a copy saved by an older version.
  const group = submission.group ?? null
  if (actions.reason === 'nothingToSubmit')
    return <p className="m-0 text-body-m text-on-surface-variant">{t('assign.nothingToSubmit')}</p>

  const date = (value: string) => format.custom(Date.parse(value), dateTimeOptions)
  const extension = submission.extensionDueAt ? Date.parse(submission.extensionDueAt) : null
  const due = rules.dueAt ? Date.parse(rules.dueAt) : null
  const effectiveDue = extension !== null && (due === null || extension > due) ? extension : due
  const taken = handInWindow(rules, submission, now)
  const until = changeableUntil(taken)
  // Offline is offline; a refresh that failed is said as such, not as "no connection" (#115).
  const offline = !online
  const stale = assignment.error !== null
  const text = stage.text
  const textChanged = text !== null && text !== submission.text
  // The app writes plain text.
  const losesFormatting = submission.textHasFormatting && textChanged && text.trim() !== ''
  const staged = stage.files
  // Handed-in files stay unless taken out; one without a fileId (an older API) can't be kept.
  const removedIds = stage.removed
  const filesChanged = staged.length > 0 || removedIds.length > 0
  const kept = submission.files.flatMap((file) =>
    file.fileId && !removedIds.includes(file.fileId)
      ? [{ fileId: file.fileId, name: file.name, bytes: file.bytes }]
      : [],
  )
  const dropped = submission.files.filter(
    (file) => !file.fileId || removedIds.includes(file.fileId),
  )
  const unkeepable = submission.files.some((file) => !file.fileId)
  const needsStatement = !rules.drafts && !!rules.statement
  const problems = setProblems({
    rules,
    submission,
    added: staged.map((item) => ({ name: item.file.name })),
    files: [...kept, ...staged.map((item) => ({ name: item.file.name }))],
    filesChanged,
    text: textChanged ? text : null,
    textBase: stage.textBase,
    statementAccepted: stage.statement,
    needsStatement,
  })
  const names = [...kept, ...staged.map((item) => ({ name: item.file.name }))]
  const badFile = staged.find(
    (item) => fileProblems({ name: item.file.name, size: item.file.size }, names, rules).length > 0,
  )
  const offers = canStage ? setOffers(staged, rules) : []
  const converting = stage.converting.length > 0

  // Moodle calls a submission graded while it is still being marked (a marking workflow): the
  // grade's state says which (an older saved copy has none).
  const status =
    detail.gradeState === 'inMarking'
      ? t('assign.status.inMarking')
      : submission.graded
        ? t('assign.status.graded')
        : submission.status === 'submitted'
          ? t('assign.status.submitted')
          : submission.status === 'draft'
            ? t('assign.status.draft')
            : submission.status === 'reopened'
              ? t('assign.status.reopened')
              : // A copy saved before the group's work was read: "nothing handed in" may be wrong.
                rules.groupWork && !group
                ? null
                : t('assign.status.nothing')

  const limits = [
    rules.files &&
      (rules.files.maxBytes > 0
        ? t('assign.limits', {
            count: rules.files.maxFiles,
            files: t('assign.fileCount', { count: rules.files.maxFiles }),
            size: bytes(rules.files.maxBytes),
            types: typesText(rules.files.types),
          })
        : t('assign.limitsNoSize', {
            files: t('assign.fileCount', { count: rules.files.maxFiles }),
            types: typesText(rules.files.types),
          })),
    rules.onlineText &&
      (rules.onlineText.wordLimit
        ? t('assign.onlineTextLimit', { count: rules.onlineText.wordLimit })
        : t('assign.onlineText')),
  ].filter(Boolean)

  const setProblemText = (problem: SetProblem): string => {
    switch (problem.kind) {
      case 'typesUnknown':
        return t('assign.typesUnknown')
      case 'tooMany':
        return t('assign.tooMany', {
          count: problem.count,
          max: problem.max,
          extra: problem.count - problem.max,
        })
      case 'nothing':
        return rules.files ? t('assign.addFirst') : t('assign.writeFirst')
      case 'empty':
        return t('assign.emptyAfter')
      case 'tooManyWords':
        return t('assign.tooManyWords', {
          words: problem.words,
          count: problem.limit,
          extra: problem.words - problem.limit,
        })
      case 'embedded':
        return t('assign.embedded')
      case 'textElsewhere':
        return t('assign.elsewhere.first')
      case 'statement':
        return t('assign.statementFirst')
    }
  }
  const blocked: string | null = offline
    ? t('assign.needsConnection')
    : stale
      ? t('assign.notChecked')
      : converting
        ? t('assign.waitConversion')
        : badFile
          ? t('assign.fixFirst', { name: badFile.file.name })
          : problems[0]
            ? setProblemText(problems[0])
            : null

  const runOffer = async (offer: Offer, withoutSymbols = false) => {
    const items = stage.files.filter((item) => offer.ids.includes(item.id))
    if (offer.kind === 'server') {
      // An office file to PDF on CampusPulse's converter (spec 05 §5.5), one at a time.
      if (items.length !== 1) return
      staging.converting(cmid, offer.ids)
      setServerWait(null)
      try {
        const result = await convertOnServer(items[0].file, setServerWait)
        staging.replace(cmid, offer.ids, result)
        announce(t('assign.converted', { name: result.name }))
      } catch (error) {
        const end = conversionEndOf(error)
        staging.failed(
          cmid,
          offer.ids,
          !end || end.state === 'unavailable'
            ? 'converter'
            : end.state === 'limit'
              ? 'limit'
              : end.reason === 'passwordProtected'
                ? 'passwordProtected'
                : end.reason === 'tooBig'
                  ? 'tooBig'
                  : 'serverFailed',
        )
      } finally {
        setServerWait(null)
      }
      return
    }
    staging.converting(cmid, offer.ids)
    try {
      const result = await convert(
        offer.kind,
        items.map((item) => item.file),
        t('assign.zipName', { name: info.title }),
        { withoutSymbols },
      )
      staging.replace(cmid, offer.ids, result)
      announce(t('assign.converted', { name: result.name }))
    } catch (error) {
      if (error instanceof SymbolsMissingError)
        staging.failed(cmid, offer.ids, 'symbols', error.symbols)
      else staging.failed(cmid, offer.ids, 'unreadable')
    }
  }

  /**
   * The page may have been open for hours, and the student may have handed in from another device
   * meanwhile: what is on Campus Virtual is read again before the confirmation, which names what
   * stays and what goes (none opens if this can't be sent any more: the page says why).
   */
  const ask = async (mode: HandInMode) => {
    if (checking) return
    setChecking(mode)
    const before = submission.modifiedAt
    const answered = await assignment.refetch()
    setChecking(null)
    if (!answered) return
    const now = queryClient.getQueryData<CvAssignmentDetail>(
      cvAssignmentKey(rules.courseId, rules.id),
    )
    // One that went without an answer may be there by now: then there's nothing to ask.
    if (now && arrivedAfterAll(cmid, now)) return
    setNewer(now?.submission.modifiedAt !== before)
    setConfirm(mode)
  }
  // What the fresh read shows can stop it: the reason is by the button, or in its place.
  const askable = confirm === 'submit' ? actions.submitForGrading : actions.edit && !blocked
  if (confirm && !askable) setConfirm(null)

  const send = (mode: HandInMode, acceptStatement: boolean) => {
    setConfirm(null)
    // As the dialog showed it.
    const { modifiedAt } = submission
    const courseId = rules.courseId
    if (mode === 'submit')
      void submitForGrading({ cmid, courseId, assignmentId: rules.id, acceptStatement, modifiedAt })
    else
      void handIn({
        cmid,
        courseId,
        assignmentId: rules.id,
        files:
          rules.files && filesChanged ? { keep: kept, add: staged.map((item) => item.file) } : null,
        text: textChanged ? text : null,
        acceptStatement: needsStatement && stage.statement,
        draft: mode === 'draft',
        modifiedAt,
        onDone: (current) =>
          staging.sent(cmid, { files: staged, text, removed: removedIds }, current),
      })
  }
  // After a failure: the same confirmation as the button's, with what is there now. The files and the
  // text may have been corrected since; a draft's changes are saved before it's submitted.
  const again: HandInMode | null =
    filesChanged || textChanged
      ? blocked
        ? null
        : rules.drafts
          ? 'draft'
          : 'handIn'
      : actions.submitForGrading && !offline && !stale
        ? 'submit'
        : null

  const failureText = (failure: Failure): ReactNode => {
    switch (failure.kind) {
      case 'refused':
        return t(failure.changed ? 'assign.refusedPartly' : 'assign.refused', {
          message: failure.reasons.join(' ') || t('assign.refusedNoReason'),
        })
      case 'notAllowed':
        return failure.reason ? t(`assign.reason.${failure.reason}`) : t('assign.notAllowedNow')
      case 'invalid':
        return t('assign.invalid')
      case 'written':
        return t('assign.written')
      case 'stopped':
      case 'upload':
        return t('assign.notHandedIn')
      case 'notArrived':
        return t('assign.notArrived')
      case 'unknown':
        return t('assign.notKnown')
      case 'differs':
        return t('assign.differs')
      case 'unavailable':
        return t('assign.unavailable')
      case 'changed':
        return t('assign.changedMeanwhile')
      case 'wait':
        return failure.until
          ? t('assign.waitUntil', { time: format.time(failure.until) })
          : t('assign.wait')
      default:
        return t('assign.failed')
    }
  }

  const showReceipt = sending.phase === 'done'
  const savedSent = savedHashes(cmid, submission.modifiedAt)
  const hasSomething = submission.files.length > 0 || submission.text.trim() !== ''
  const textWords = submission.text.trim() ? countWords(submission.text) : 0
  const editing = actions.edit && !busy && !showReceipt

  // Why the button is off, said under it (and named by it) once there is something to send.
  const blockedShown = !!blocked && (filesChanged || textChanged)
  const actionsBar = (
    <div className="flex flex-col gap-2">
      {!rules.drafts && (actions.edit || staged.length > 0) && (
        <p className="m-0 text-body-m">
          {until
            ? t(until.onTime ? 'assign.noDraftsOnTime' : 'assign.noDraftsUntil', {
                date: date(until.at),
              })
            : t('assign.noDrafts')}
        </p>
      )}
      {blockedShown && (
        <p id={describedBy} className="m-0 text-body-s text-on-surface-variant">
          {blocked}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {rules.drafts ? (
          <>
            <Button
              variant={
                actions.submitForGrading && !filesChanged && !textChanged ? 'tonal' : 'filled'
              }
              icon="draft"
              disabled={!!blocked}
              aria-describedby={blockedShown ? describedBy : undefined}
              loading={checking === 'draft'}
              onClick={() => void ask('draft')}
            >
              {t('assign.saveDraft')}
            </Button>
            {actions.submitForGrading && !filesChanged && !textChanged && (
              <Button
                icon="upload"
                disabled={offline || stale}
                loading={checking === 'submit'}
                onClick={() => void ask('submit')}
              >
                {t('assign.submitButton')}
              </Button>
            )}
          </>
        ) : (
          <Button
            icon="upload"
            disabled={!!blocked}
            aria-describedby={blockedShown ? describedBy : undefined}
            loading={checking === 'handIn'}
            onClick={() => void ask('handIn')}
          >
            {staged.length > 0
              ? t('assign.handIn', { count: staged.length })
              : filesChanged
                ? t('assign.handInChanges')
                : t('assign.handInText')}
          </Button>
        )}
      </div>
    </div>
  )

  return (
    <section
      ref={root}
      aria-labelledby={`submission-${cmid}`}
      className="flex flex-col gap-3 rounded-xl bg-surface-container p-4"
    >
      <VisuallyHidden live>{said}</VisuallyHidden>
      {offline && (
        <SavedDataNotice
          query={{
            data: detail,
            dataUpdatedAt: assignment.dataUpdatedAt,
            isError: false,
            isFetching: assignment.isFetching,
            refetch: assignment.refetch,
          }}
        />
      )}
      {stale && !offline && (
        <CvNotice
          problem={cvProblemOf(assignment.error) ?? 'failed'}
          context="activity"
          savedAt={assignment.dataUpdatedAt}
          onRetry={() => void assignment.refetch()}
          retrying={assignment.isFetching}
        />
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={`submission-${cmid}`} className="m-0 text-title-m">
          {!group
            ? t('assign.yourSubmission')
            : group.name
              ? t('assign.group.titleOf', { group: group.name })
              : t('assign.group.title')}
        </h3>
        {!showReceipt && <span className="text-label-l text-on-surface-variant">{status}</span>}
      </div>

      {showReceipt ? (
        <Receipt
          receipt={sending.receipt}
          assignment={info.title}
          course={info.course?.fullName ?? ''}
          changes={
            actions.edit && until
              ? t(until.onTime ? 'assign.receipt.onTime' : 'assign.receipt.until', {
                  date: date(until.at),
                })
              : null
          }
          onChange={actions.edit ? () => dismissSending(cmid) : null}
        />
      ) : group ? (
        <GroupWork submission={submission} group={group} />
      ) : (
        hasSomething && (
          <div className="flex flex-col gap-1">
            <p className="m-0 text-body-s text-on-surface-variant">
              {submission.modifiedAt
                ? t('assign.onCvSince', { date: date(submission.modifiedAt) })
                : t('assign.onCv')}
            </p>
            <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t('assign.onCv')}>
              {submission.files.map((file) => {
                const out = filesChanged && dropped.includes(file)
                return (
                  <li
                    key={file.name}
                    className={`flex min-h-12 items-center gap-3 rounded-md bg-surface-container-high py-1 pr-1 pl-3 ${
                      out ? 'text-on-surface-variant' : ''
                    }`}
                  >
                    <Icon
                      name={FILE_ICON[kindOfFile(file.name)]}
                      size={20}
                      className="text-on-surface-variant"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`truncate text-body-m ${out ? 'line-through' : ''}`}>
                        {file.name}
                      </span>
                      {out && (
                        <span className="text-body-s">
                          {file.fileId ? t('assign.takenOut') : t('assign.cantKeep')}
                        </span>
                      )}
                    </span>
                    <span className="text-body-s text-on-surface-variant tabular-nums">
                      {bytes(file.bytes)}
                    </span>
                    {editing && canStage && file.fileId && (
                      <Button
                        variant="text"
                        size="sm"
                        icon={out ? 'undo' : undefined}
                        aria-label={
                          out
                            ? t('assign.putBackNamed', { name: file.name })
                            : t('assign.takeOutNamed', { name: file.name })
                        }
                        onClick={() => {
                          staging.removeSubmitted(cmid, file.fileId ?? '', !out)
                          announce(
                            out
                              ? t('assign.putBackSaid', { name: file.name })
                              : t('assign.takenOutSaid', { name: file.name }),
                          )
                        }}
                      >
                        {out ? t('assign.putBack') : t('assign.takeOut')}
                      </Button>
                    )}
                  </li>
                )
              })}
              {textWords > 0 && (
                <li className="flex items-center gap-3 rounded-md bg-surface-container-high px-3 py-2">
                  <Icon name="edit" size={20} className="text-on-surface-variant" />
                  <span className="min-w-0 flex-1 text-body-m">
                    {t('assign.textWords', { count: textWords })}
                  </span>
                </li>
              )}
            </ul>
            <div className="flex flex-wrap items-center gap-x-2">
              {savedSent && (
                <p className="m-0 min-w-0 flex-1 text-body-s text-on-surface-variant">
                  {t('assign.sentFromHere')}
                </p>
              )}
              <Button
                variant="text"
                size="sm"
                icon="contentCopy"
                className="-ml-2"
                onClick={() =>
                  copyReceipt(
                    {
                      kind: submission.status === 'draft' ? 'draft' : 'handedIn',
                      at: submission.modifiedAt ? Date.parse(submission.modifiedAt) : Date.now(),
                      files: submission.files.map(({ name, bytes: size }) => ({
                        name,
                        bytes: size,
                      })),
                      sent: savedSent ?? [],
                      matches: true,
                      words: textWords || null,
                    },
                    info.title,
                    info.course?.fullName ?? '',
                  )
                }
              >
                {t('assign.copyReceipt')}
              </Button>
            </div>
          </div>
        )
      )}

      {/* A group's work isn't handed in here: what it takes is on Campus Virtual. */}
      {limits.length > 0 && !showReceipt && !group && (
        <p className="m-0 text-body-m text-on-surface-variant">{limits.join('. ')}</p>
      )}

      {submission.extensionDueAt && (
        <p className="m-0 text-body-m text-primary">
          {t('assign.extension', { date: date(submission.extensionDueAt) })}
        </p>
      )}
      {actions.edit && taken.state === 'late' && (
        <p className="m-0 text-body-m text-error">
          {taken.closes
            ? t('assign.lateAccepted', { date: date(taken.closes) })
            : t('assign.lateAcceptedNoEnd')}
        </p>
      )}
      {/* The cut-off passed while this was open: Campus Virtual's own answer comes with the next read. */}
      {actions.edit && taken.state === 'closed' && !showReceipt && (
        <p className="m-0 text-body-m">{t('assign.reason.closed')}</p>
      )}
      {!actions.edit && actions.reason && !showReceipt && (
        <div className="flex flex-col items-start gap-2">
          <p className="m-0 text-body-m">
            {actions.reason === 'notOpen' && rules.opensAt
              ? t('assign.reason.notOpenOn', { date: date(rules.opensAt) })
              : actions.reason === 'needsCampusVirtual' && rules.groupWork
                ? t('assign.reason.groupWork')
                : t(`assign.reason.${actions.reason}`)}
          </p>
          {actions.reason === 'needsCampusVirtual' && info.cvUrl && (
            <CvLink href={info.cvUrl} variant="tonal" />
          )}
        </div>
      )}

      {actions.edit && rules.files?.unknownTypes && !showReceipt && (
        <div className="flex flex-col items-start gap-2">
          <p className="m-0 text-body-m">{t('assign.typesUnknown')}</p>
          {info.cvUrl && <CvLink href={info.cvUrl} variant="tonal" />}
        </div>
      )}

      {editing && stage.restored && (
        <p className="m-0 flex items-center gap-1.5 text-body-s text-on-surface-variant">
          <Icon name="history" size={16} />
          {t('assign.restored')}
        </p>
      )}

      {editing && canStage && (
        <div className="flex flex-col gap-2">
          {submission.files.length > 0 && !filesChanged && (
            <p className="m-0 text-body-s text-on-surface-variant">
              {unkeepable
                ? t('assign.replaceNote')
                : submission.status === 'draft'
                  ? t('assign.keepNoteDraft')
                  : t('assign.keepNote')}
            </p>
          )}
          {!touch ? (
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg border-2 border-dashed border-outline-variant px-4 py-4 text-body-m text-on-surface-variant">
              <span>{t('assign.drop')}</span>
              <Button variant="tonal" icon="add" onClick={() => files.current?.click()}>
                {t('assign.addFiles')}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="tonal" icon="add" onClick={() => files.current?.click()}>
                {t('assign.addFiles')}
              </Button>
              <Button variant="tonal" icon="photoCamera" onClick={() => camera.current?.click()}>
                {t('assign.takePhoto')}
              </Button>
            </div>
          )}
          <input
            ref={files}
            type="file"
            multiple
            className="hidden"
            aria-label={t('assign.addFilesTypes', { types: typesText(rules.files?.types ?? []) })}
            onChange={(event) => {
              const picked = [...(event.target.files ?? [])]
              staging.add(cmid, picked)
              if (picked.length) announce(t('assign.added', { count: picked.length }))
              event.target.value = ''
            }}
          />
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            aria-label={t('assign.takePhoto')}
            onChange={(event) => {
              staging.add(cmid, [...(event.target.files ?? [])])
              event.target.value = ''
            }}
          />
          {offers.length > 0 && (
            <div className="flex flex-col gap-2 rounded-lg bg-secondary-container px-3 py-2 text-on-secondary-container">
              {offers.map((offer) => (
                <div
                  key={`${offer.kind}-${offer.ids.join()}`}
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className="min-w-0 flex-1 text-body-m">
                    {offer.kind === 'zip'
                      ? t('assign.offerZip', {
                          count: staged.length,
                          max: rules.files?.maxFiles ?? 1,
                        })
                      : offer.kind === 'pdfsToPdf'
                        ? t('assign.offerPdfs', {
                            count: offer.ids.length,
                            max: rules.files?.maxFiles ?? 1,
                          })
                        : t('assign.offerImages', { count: offer.ids.length })}
                  </span>
                  <Button
                    variant="filled"
                    size="sm"
                    icon={offer.kind === 'zip' ? 'folderZip' : 'pictureAsPdf'}
                    disabled={converting}
                    onClick={() => void runOffer(offer)}
                  >
                    {offer.kind === 'zip'
                      ? t('assign.zip')
                      : offer.kind === 'pdfsToPdf'
                        ? t('assign.combinePdfs', { count: offer.ids.length })
                        : t('assign.combineImages', { count: offer.ids.length })}
                  </Button>
                </div>
              ))}
            </div>
          )}
          {staged.length > 0 && (
            <>
              <p className="m-0 text-label-l">
                {t('assign.readyCount', {
                  ready: staged.filter(
                    (item) =>
                      fileProblems({ name: item.file.name, size: item.file.size }, names, rules)
                        .length === 0,
                  ).length,
                  count: staged.length,
                })}
              </p>
              <StagedList
                cmid={cmid}
                stage={stage}
                rules={rules}
                reorder={orderMatters(offers)}
                onOffer={(offer, withoutSymbols) => void runOffer(offer, withoutSymbols)}
                announce={announce}
                disabled={busy}
                kept={kept}
                serverWait={serverWait}
              />
            </>
          )}
        </div>
      )}

      {editing && problems.some(({ kind }) => kind === 'textElsewhere') && (
        <TextElsewhere
          text={submission.text}
          since={submission.modifiedAt && date(submission.modifiedAt)}
          onKeep={() => staging.keepText(cmid, submission.text)}
          onTake={() => {
            staging.setTextAside(cmid)
            announce(t('assign.elsewhere.taken'))
          }}
        />
      )}
      {editing && stage.textAside !== null && (
        <p className="m-0 flex flex-wrap items-center gap-x-1.5 text-body-s text-on-surface-variant">
          <Icon name="history" size={16} />
          {t('assign.elsewhere.aside', { count: countWords(stage.textAside) })}
          <Button
            variant="text"
            size="sm"
            icon="undo"
            onClick={() => {
              staging.takeTextBack(cmid, submission.text)
              announce(t('assign.elsewhere.backSaid'))
            }}
          >
            {t('assign.elsewhere.back')}
          </Button>
        </p>
      )}
      {editing && rules.onlineText && (
        <div className="flex flex-col gap-1">
          <TextArea
            label={t('assign.textLabel')}
            value={text ?? submission.text}
            onChange={(event) => staging.text(cmid, event.target.value, submission.text)}
            rows={6}
            disabled={submission.textHasEmbeddedFiles}
            hint={
              submission.textHasEmbeddedFiles
                ? t('assign.embedded')
                : losesFormatting
                  ? t('assign.confirm.losesFormatting')
                  : undefined
            }
          />
          <WordCount
            count={countWords(text ?? submission.text)}
            limit={rules.onlineText.wordLimit}
          />
        </div>
      )}

      {editing && needsStatement && (
        <label className="flex items-start gap-3 rounded-md bg-surface-container-high p-3 text-body-m">
          <input
            type="checkbox"
            className="cp-checkbox mt-0.5"
            checked={stage.statement}
            onChange={(event) => staging.statement(cmid, event.target.checked)}
          />
          <span className="whitespace-pre-line">{rules.statement}</span>
        </label>
      )}

      {busy ? (
        <SendSteps sending={sending} onStop={() => stopSending(cmid)} />
      ) : (
        !showReceipt &&
        (actions.edit || actions.submitForGrading) &&
        (frame === 'screen' && staged.length > 0 ? (
          <div className="sticky bottom-0 z-10 -mx-4 -mb-4 rounded-b-xl bg-surface-container-high px-4 py-3">
            {actionsBar}
          </div>
        ) : (
          actionsBar
        ))
      )}

      {sending.phase === 'failed' &&
        (sending.failure.kind === 'reconnect' || sending.failure.kind === 'notConnected' ? (
          <CvNotice problem={sending.failure.kind} context="activity" />
        ) : (
          <Banner
            tone={sending.failure.kind === 'written' ? 'info' : 'error'}
            role="alert"
            action={
              <div className="flex flex-wrap gap-1">
                {sending.failure.kind === 'written' ? (
                  <Button variant="text" size="sm" icon="refresh" onClick={() => readWritten(cmid)}>
                    {t('assign.loadAgain')}
                  </Button>
                ) : (
                  again &&
                  sending.failure.kind !== 'notAllowed' && (
                    <Button
                      variant="text"
                      size="sm"
                      icon="refresh"
                      loading={checking !== null}
                      onClick={() => void ask(again)}
                    >
                      {t('assign.tryAgain')}
                    </Button>
                  )
                )}
                <Button variant="text" size="sm" onClick={() => dismissSending(cmid)}>
                  {t('common.dismiss')}
                </Button>
              </div>
            }
          >
            {failureText(sending.failure)}
            {sending.failure.kind === 'invalid' && sending.failure.problems.length > 0 && (
              <span className="block text-body-s">
                {sending.failure.problems.map((problem) => problem.name ?? problem.kind).join(', ')}
              </span>
            )}
          </Banner>
        ))}

      <AnimatePresence>
        {dropRect && (
          <m.div
            key="drop"
            aria-hidden="true"
            className="pointer-events-none fixed z-50 grid place-items-center rounded-xl border-2 border-dashed border-primary bg-surface-container-low/90 p-6 backdrop-blur-sm"
            style={{
              left: dropRect.left,
              top: dropRect.top,
              width: dropRect.width,
              height: dropRect.height,
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={springs.effectsFast}
          >
            <span className="flex max-w-full items-center gap-3 rounded-xl bg-primary-container px-5 py-4 text-title-m text-on-primary-container">
              <Icon name="upload" />
              <span className="min-w-0">{t('assign.dropOverlay', { name: info.title })}</span>
            </span>
          </m.div>
        )}
      </AnimatePresence>

      <HandInDialog
        open={confirm !== null}
        mode={confirm ?? 'handIn'}
        rules={rules}
        submission={submission}
        files={staged.map((item) => item.file)}
        kept={filesChanged ? kept : []}
        removed={filesChanged ? dropped : []}
        newer={newer}
        text={textChanged ? text : null}
        losesFormatting={losesFormatting}
        dueAt={effectiveDue}
        now={now}
        onCancel={() => setConfirm(null)}
        onConfirm={(accepted) => confirm && send(confirm, accepted)}
      />
    </section>
  )
}

function WordCount({ count, limit }: { count: number; limit: number | null }) {
  const { t } = useTranslation()
  const words =
    limit !== null
      ? t('assign.wordsOf', { words: count, count: limit })
      : t('assign.words', { count })
  useSaidNearLimit(count, limit, words)
  const over = limit !== null && count > limit
  return (
    <p
      className={`m-0 text-right text-body-s tabular-nums ${
        over ? 'text-error' : 'text-on-surface-variant'
      }`}
    >
      {words}
    </p>
  )
}
