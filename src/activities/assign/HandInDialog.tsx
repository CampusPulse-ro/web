import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CvAssignment, CvSubmission } from '../../api/useCampusVirtualActivities'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Modal, ModalActions } from '../../components/Modal'
import { Steps } from '../../components/Steps'
import { useBytes } from '../../i18n/bytes'
import { useRelativeDue } from '../../i18n/due'
import { useDateTimeFormat } from '../../i18n/format'
import { dateTimeOptions } from '../dates'
import { changeableUntil, countWords, handInWindow } from './checks'

export type HandInMode = 'handIn' | 'draft' | 'submit'

/**
 * The confirmation that names what changes (spec 05 §5.6): which files go, which go away, the text,
 * that it is late, until when it can be changed. What can't be undone takes a second step in the
 * same dialog: submitting for grading (after the statement, when there is one), or handing in
 * after the due date with no cut-off. Focus starts on Cancel.
 */
export function HandInDialog({
  open,
  mode,
  rules,
  submission,
  files,
  kept,
  removed,
  newer,
  text,
  losesFormatting,
  dueAt,
  now,
  onCancel,
  onConfirm,
}: {
  open: boolean
  mode: HandInMode
  rules: CvAssignment
  submission: CvSubmission
  /** The new files. */
  files: File[]
  /** The handed-in files that stay (the save sends the file set when there are new or removed). */
  kept: { name: string; bytes: number }[]
  /** The handed-in files that go. */
  removed: { name: string }[]
  /** The student hasn't seen this version yet: it was found a moment ago. */
  newer: boolean
  text: string | null
  /** The text it replaces has formatting, which the new one can't have. */
  losesFormatting: boolean
  /** The effective due date (an extension's when there is one). */
  dueAt: number | null
  now: number
  onCancel: () => void
  onConfirm: (acceptStatement: boolean) => void
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const relative = useRelativeDue()
  const format = useDateTimeFormat()
  const statementId = useId()
  const [step, setStep] = useState<1 | 2>(1)
  const [accepted, setAccepted] = useState(false)
  const [shownFor, setShownFor] = useState(open)
  if (shownFor !== open) {
    setShownFor(open)
    if (open) {
      setStep(1)
      setAccepted(false)
    }
  }

  const late = mode !== 'submit' && dueAt !== null && dueAt < now
  // Only submitting a draft for grading is for good: the rest can be changed while work is taken.
  const twoSteps = mode === 'submit'
  const until = changeableUntil(handInWindow(rules, submission, now))
  const replacing = submission.files.length > 0 && (files.length > 0 || removed.length > 0)
  const total = kept.length + files.length
  const needsStatement = mode === 'submit' && !!rules.statement
  const words = text !== null && text.trim() ? countWords(text) : null

  const title =
    step === 2
      ? t('assign.confirm.submitTitle')
      : mode === 'draft'
        ? t('assign.confirm.draftTitle')
        : mode === 'submit'
          ? t('assign.confirm.statementTitle')
          : replacing
            ? t('assign.confirm.replaceTitle')
            : t('assign.confirm.title')

  const fileList = (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {kept.map((file) => (
        <li key={`kept-${file.name}`} className="flex gap-2 text-body-m">
          <span className="min-w-0 flex-1 truncate">{file.name}</span>
          <span className="text-on-surface-variant tabular-nums">
            {t('assign.confirm.kept', { size: bytes(file.bytes) })}
          </span>
        </li>
      ))}
      {files.map((file) => (
        <li key={file.name} className="flex gap-2 text-body-m">
          <span className="min-w-0 flex-1 truncate">{file.name}</span>
          <span className="text-on-surface-variant tabular-nums">
            {replacing ? t('assign.confirm.new', { size: bytes(file.size) }) : bytes(file.size)}
          </span>
        </li>
      ))}
      {removed.map((file) => (
        <li key={`gone-${file.name}`} className="flex gap-2 text-body-m text-error">
          <span className="min-w-0 flex-1 truncate line-through">{file.name}</span>
          <span>{t('assign.confirm.removed')}</span>
        </li>
      ))}
    </ul>
  )

  return (
    <Modal
      open={open}
      onClose={onCancel}
      variant="dialog"
      icon={mode === 'draft' ? 'draft' : 'upload'}
      title={title}
    >
      <Steps step={String(step)} direction={step === 2 ? 1 : -1}>
        {step === 1 ? (
          <div className="flex flex-col gap-3">
            {late && (
              <p className="m-0 text-body-m text-error">
                {t('assign.confirm.late', { late: relative(dueAt ?? now, now) })}
              </p>
            )}
            {newer && (
              <Banner tone="info">
                {submission.modifiedAt
                  ? t('assign.confirm.newer', {
                      date: format.custom(Date.parse(submission.modifiedAt), dateTimeOptions),
                    })
                  : t('assign.confirm.newerGone')}
              </Banner>
            )}
            {mode === 'submit' ? (
              <>
                {rules.statement && (
                  <p className="m-0 rounded-md bg-surface-container-high p-3 text-body-m whitespace-pre-line">
                    {rules.statement}
                  </p>
                )}
                {needsStatement && (
                  <label className="flex items-start gap-3 text-body-m">
                    <input
                      type="checkbox"
                      className="cp-checkbox mt-0.5"
                      checked={accepted}
                      onChange={(event) => setAccepted(event.target.checked)}
                      aria-describedby={statementId}
                    />
                    <span id={statementId}>{t('assign.confirm.acceptStatement')}</span>
                  </label>
                )}
                <p className="m-0 text-body-m text-on-surface-variant">
                  {submission.files.length > 0
                    ? t('assign.confirm.submitBody', { count: submission.files.length })
                    : t('assign.confirm.submitBodyText')}
                </p>
              </>
            ) : (
              <>
                <p className="m-0 text-body-m text-on-surface-variant">
                  {mode === 'draft'
                    ? t('assign.confirm.draftBody')
                    : total > 0
                      ? t('assign.confirm.body', { count: total })
                      : t('assign.confirm.textBody')}
                </p>
                {(total > 0 || removed.length > 0) && fileList}
                {words !== null && (
                  <p className="m-0 text-body-m">{t('assign.confirm.text', { count: words })}</p>
                )}
                {losesFormatting && (
                  <p className="m-0 text-body-m">{t('assign.confirm.losesFormatting')}</p>
                )}
                {mode === 'handIn' && until && (
                  <p className="m-0 text-body-m text-on-surface-variant">
                    {t(until.onTime ? 'assign.confirm.onTime' : 'assign.confirm.until', {
                      date: format.custom(Date.parse(until.at), dateTimeOptions),
                    })}
                  </p>
                )}
              </>
            )}
            <ModalActions>
              <Button variant="text" onClick={onCancel} data-autofocus>
                {t('assign.confirm.cancel')}
              </Button>
              {twoSteps ? (
                <Button disabled={needsStatement && !accepted} onClick={() => setStep(2)}>
                  {t('assign.confirm.continue')}
                </Button>
              ) : (
                <Button
                  icon={mode === 'draft' ? 'draft' : 'upload'}
                  onClick={() => onConfirm(false)}
                >
                  {mode === 'draft'
                    ? t('assign.saveDraft')
                    : replacing
                      ? t('assign.confirm.replace')
                      : t('assign.confirm.handIn')}
                </Button>
              )}
            </ModalActions>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="m-0 text-body-m">{t('assign.confirm.final')}</p>
            <ModalActions>
              <Button variant="text" onClick={() => setStep(1)} data-autofocus>
                {t('assign.confirm.back')}
              </Button>
              <Button icon="upload" onClick={() => onConfirm(accepted)}>
                {t('assign.submitForGrading')}
              </Button>
            </ModalActions>
          </div>
        )}
      </Steps>
    </Modal>
  )
}
