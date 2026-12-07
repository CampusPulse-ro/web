import { useTranslation } from 'react-i18next'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { LinearProgress } from '../components/LinearProgress'
import { Modal, ModalActions } from '../components/Modal'
import { useBytes } from '../i18n/bytes'
import { dismissSaving, stopSaving, useSaveJob } from './saveJobs'

/** "Save 48 files, 112 MB, on this device?": asked before a course's files are saved. */
export function SaveCourseDialog({
  open,
  count,
  size,
  onSave,
  onClose,
}: {
  open: boolean
  count: number
  size: number
  onSave: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="dialog"
      icon="cloudDownload"
      title={t('storage.saveCourseTitle', { count, size: bytes(size) })}
      description={t('storage.saveCourseBody')}
    >
      <ModalActions>
        <Button variant="text" onClick={onClose}>
          {t('storage.cancel')}
        </Button>
        <Button onClick={onSave}>{t('storage.saveCourse')}</Button>
      </ModalActions>
    </Modal>
  )
}

/** "Remove 48 saved files of SVV from this device?" */
export function RemoveCourseDialog({
  open,
  count,
  name,
  onRemove,
  onClose,
}: {
  open: boolean
  count: number
  name: string
  onRemove: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="dialog"
      icon="delete"
      iconTone="error"
      title={t('storage.removeCourseTitle', { count, name })}
      description={t('storage.removeBody')}
    >
      <ModalActions>
        <Button variant="text" onClick={onClose}>
          {t('storage.keep')}
        </Button>
        <Button variant="danger" onClick={onRemove}>
          {t('storage.remove')}
        </Button>
      </ModalActions>
    </Modal>
  )
}

/** How far saving a course's files has got, with Stop; then what was saved, dismissible. */
export function SaveProgress({ courseId }: { courseId: number }) {
  const { t } = useTranslation()
  const job = useSaveJob(courseId)
  if (!job) return null
  if (job.running)
    return (
      <div role="status" className="flex flex-col gap-2 rounded-lg bg-surface-container px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1 text-body-m">
            {t('storage.saving', { done: job.done, total: job.total })}
          </span>
          <Button variant="text" size="sm" icon="stopCircle" onClick={() => stopSaving(courseId)}>
            {t('storage.stop')}
          </Button>
        </div>
        <LinearProgress
          value={job.total ? job.done / job.total : 0}
          label={t('storage.savingLabel')}
        />
      </div>
    )
  const saved = job.done - job.failed
  return (
    <Banner
      tone={job.failed ? 'info' : 'success'}
      icon="cloudDone"
      role="status"
      dismissLabel={t('storage.dismiss')}
      onDismiss={() => dismissSaving(courseId)}
    >
      {job.stopped
        ? t('storage.stopped', { done: saved, total: job.total })
        : job.failed
          ? t('storage.savedSome', { done: saved, failed: job.failed })
          : t('storage.savedAll', { count: saved })}
    </Banner>
  )
}
