import { useTranslation } from 'react-i18next'
import type { CvSubmission } from '../../api/useCampusVirtualActivities'
import { useDateTimeFormat } from '../../i18n/format'
import { dateTimeOptions } from '../dates'
import { HandedInFiles } from './Feedback'

/**
 * What the student's group handed in on a group assignment, to read: its files open like any other,
 * and its text shows. It is changed on Campus Virtual only (the API can't keep a teammate's save
 * made a moment before from being written over).
 */
export function GroupWork({
  submission,
  group,
}: {
  submission: CvSubmission
  group: NonNullable<CvSubmission['group']>
}) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const { files, text, modifiedAt, status } = submission
  /** Campus Virtual counts the student among those it waits for until they have submitted it too. */
  const waitsFor = (): string | false => {
    const count = group.waitingFor
    if (count === 0) return false
    if (group.submittedByYou) return t('assign.group.waiting', { count })
    return count === 1
      ? t('assign.group.waitingYou')
      : t('assign.group.waitingYouAnd', { count: count - 1 })
  }
  const notes = [
    group.isDefault && t('assign.group.shared'),
    group.submittedByYou &&
      (status !== 'submitted' || group.waitingFor > 0) &&
      t('assign.group.byYou'),
    waitsFor(),
  ].filter((note) => note !== false)
  return (
    <div className="flex flex-col gap-2">
      {notes.map((note) => (
        <p key={note} className="m-0 text-body-m">
          {note}
        </p>
      ))}
      {(files.length > 0 || text.trim() !== '') && modifiedAt && (
        <p className="m-0 text-body-s text-on-surface-variant">
          {t('assign.onCvSince', { date: format.custom(Date.parse(modifiedAt), dateTimeOptions) })}
        </p>
      )}
      {files.length > 0 && <HandedInFiles files={files} label={t('assign.group.files')} />}
      {text.trim() !== '' && (
        // Focusable: a long one scrolls, from the keyboard too.
        <p
          tabIndex={0}
          aria-label={t('assign.group.text')}
          className="m-0 max-h-60 overflow-y-auto rounded-md bg-surface-container-high p-3 text-body-m whitespace-pre-line"
        >
          {text}
        </p>
      )}
    </div>
  )
}
