import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CourseAvatar } from '../activities/CourseAvatar'
import { useCourseLooks } from '../activities/courseLook'
import { useCvCourses } from '../api/useCampusVirtualActivities'
import { useAuth } from '../auth'
import { Button } from '../components/Button'
import { LinearProgress } from '../components/LinearProgress'
import { List, ListItem, SectionTitle } from '../components/List'
import { Modal, ModalActions } from '../components/Modal'
import { useSnackbar } from '../components/snackbarContext'
import { SwitchRow } from '../components/Switch'
import { useBytes } from '../i18n/bytes'
import {
  removeAllFiles,
  removeCourseFiles,
  removeKept,
  setKeepsOpenedFiles,
  useDeviceFiles,
  useKeepsOpenedFiles,
} from './device'

type Removing =
  | { kind: 'course'; courseId: number; name: string; count: number }
  | { kind: 'kept' }
  | { kind: 'all' }

/**
 * Profile → Storage on this device (`courses-ux/04` §4.6): what saved and kept files use against
 * what the browser allows, per course, the files kept automatically, Keep files I open, and Remove
 * all. Each removal asks first. Sign-out removes them all anyway.
 */
export function StorageSection() {
  const { t } = useTranslation()
  const bytes = useBytes()
  const snack = useSnackbar()
  const { user } = useAuth()
  const entries = useDeviceFiles()
  const keepOpened = useKeepsOpenedFiles()
  const courses = useCvCourses(user?.uptLinked ?? false)
  const looks = useCourseLooks()
  const [quota, setQuota] = useState<number | null>(null)
  const [removing, setRemoving] = useState<Removing | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void navigator.storage
      ?.estimate?.()
      .then((estimate) => setQuota(estimate.quota ?? null))
      .catch(() => undefined)
  }, [])

  const { total, kept, keptCount, byCourse } = useMemo(() => {
    const byCourse = new Map<number, { count: number; size: number }>()
    let total = 0
    let kept = 0
    let keptCount = 0
    for (const entry of Object.values(entries)) {
      total += entry.size
      if (!entry.saved) {
        kept += entry.size
        keptCount += 1
        continue
      }
      const id = entry.courseId ?? 0
      const now = byCourse.get(id) ?? { count: 0, size: 0 }
      byCourse.set(id, { count: now.count + 1, size: now.size + entry.size })
    }
    return { total, kept, keptCount, byCourse }
  }, [entries])

  const courseOf = (id: number) => courses.data?.find((course) => course.id === id)

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    try {
      if (removing.kind === 'course') await removeCourseFiles(removing.courseId)
      else if (removing.kind === 'kept') await removeKept()
      else await removeAllFiles()
      snack(t('storage.removed'))
      setRemoving(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="profile-storage">
      <SectionTitle id="profile-storage">{t('storage.title')}</SectionTitle>
      <List>
        <li className="cp-item flex-col items-stretch gap-2 py-4">
          <span className="text-body-m">
            {quota
              ? t('storage.used', { used: bytes(total), quota: bytes(quota) })
              : t('storage.usedNoQuota', { used: bytes(total) })}
          </span>
          {quota ? (
            <LinearProgress value={Math.min(1, total / quota)} label={t('storage.title')} />
          ) : null}
        </li>
        {[...byCourse].map(([courseId, { count, size }]) => {
          const course = courseOf(courseId)
          const name = course?.fullName ?? t('storage.otherFiles')
          return (
            <ListItem
              key={courseId}
              leading={<CourseAvatar look={course ? looks(course) : null} icon="folder" />}
              headline={name}
              supporting={t('storage.saved', { count, size: bytes(size) })}
              wrapTrailing
              trailing={
                <Button
                  variant="text"
                  size="sm"
                  // "Remove" alone doesn't say which, out of the row (#103).
                  aria-label={t('storage.removeCourseLabel', { name })}
                  onClick={() => setRemoving({ kind: 'course', courseId, name, count })}
                >
                  {t('storage.remove')}
                </Button>
              }
            />
          )
        })}
        <ListItem
          icon="history"
          headline={t('storage.kept')}
          supporting={t('storage.keptSize', { count: keptCount, size: bytes(kept) })}
          wrapTrailing
          trailing={
            keptCount > 0 ? (
              <Button
                variant="text"
                size="sm"
                aria-label={t('storage.removeKeptLabel')}
                onClick={() => setRemoving({ kind: 'kept' })}
              >
                {t('storage.remove')}
              </Button>
            ) : undefined
          }
        />
        <li>
          <SwitchRow
            checked={keepOpened}
            onChange={setKeepsOpenedFiles}
            icon="cloudDone"
            label={t('storage.keepOpened')}
            supporting={t('storage.keepOpenedNote')}
          />
        </li>
        <ListItem
          icon="delete"
          danger
          headline={t('storage.removeAll')}
          supporting={t('storage.signOutNote')}
          onClick={() => setRemoving({ kind: 'all' })}
          disabled={total === 0}
        />
      </List>
      <Modal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        busy={busy}
        variant="dialog"
        icon="delete"
        iconTone="error"
        title={
          removing?.kind === 'course'
            ? t('storage.removeCourseTitle', { count: removing.count, name: removing.name })
            : removing?.kind === 'kept'
              ? t('storage.removeKeptTitle')
              : t('storage.removeAllTitle', { size: bytes(total) })
        }
        description={t('storage.removeBody')}
      >
        <ModalActions>
          <Button variant="text" onClick={() => setRemoving(null)} disabled={busy}>
            {t('storage.keep')}
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void remove()}>
            {t('storage.remove')}
          </Button>
        </ModalActions>
      </Modal>
    </section>
  )
}
