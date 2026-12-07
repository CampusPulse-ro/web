import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/Button'
import { IconButton } from '../components/IconButton'
import { Modal, ModalActions } from '../components/Modal'
import { useSnackbar } from '../components/snackbarContext'
import { persistStorage, saveFile, storagePersisted, unsaveFile, useDeviceFile } from './device'
import type { FileInfo } from './meta'

const ASKED_KEY = 'campuspulse.files.askedPersist'

/**
 * Save for offline (`courses-ux/04` §4.6): the file stays on this device until removed; pressed
 * again, it is no longer saved (it may stay a while as a kept copy). The first save asks to keep
 * saved files when the browser needs space (`navigator.storage.persist`).
 */
export function SaveButton({ info }: { info: FileInfo }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const device = useDeviceFile(info.fileId)
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState(false)
  const saved = device?.saved === true

  const save = async () => {
    setSaving(true)
    try {
      await saveFile(info)
      snack(t('file.savedNow', { name: info.name }))
    } catch {
      snack(t('file.saveFailed'))
    } finally {
      setSaving(false)
    }
  }
  const onClick = async () => {
    if (saved) {
      unsaveFile(info.fileId)
      snack(t('file.unsaved', { name: info.name }))
      return
    }
    if (!localStorage.getItem(ASKED_KEY) && !(await storagePersisted())) {
      setAsking(true)
      return
    }
    void save()
  }
  const answer = async (keep: boolean) => {
    try {
      localStorage.setItem(ASKED_KEY, '1')
    } catch {
      // blocked: asked again next time
    }
    setAsking(false)
    if (keep) await persistStorage()
    void save()
  }

  return (
    <>
      <IconButton
        icon={saved ? 'cloudDone' : 'cloudDownload'}
        label={
          saved ? t('file.savedToggle', { name: info.name }) : t('file.save', { name: info.name })
        }
        aria-pressed={saved}
        disabled={saving || (!device && navigator.onLine === false)}
        onClick={() => void onClick()}
        className={saved ? 'text-primary' : ''}
      />
      <Modal
        open={asking}
        onClose={() => void answer(false)}
        title={t('storage.persistTitle')}
        variant="dialog"
      >
        <p className="m-0 text-body-m text-on-surface-variant">{t('storage.persistBody')}</p>
        <ModalActions>
          <Button variant="text" onClick={() => void answer(false)}>
            {t('storage.persistNo')}
          </Button>
          <Button onClick={() => void answer(true)}>{t('storage.persistYes')}</Button>
        </ModalActions>
      </Modal>
    </>
  )
}
