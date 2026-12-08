import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSnackbar } from '../components/snackbarContext'
import { watchForUpdates } from './updates'

/**
 * "A new version of CampusPulse is ready" with **Reload**, kept on screen until the student acts
 * (`updates.ts`): the open tab carries on with its version until then.
 */
export function UpdateNotice() {
  const { t } = useTranslation()
  const snack = useSnackbar()
  useEffect(
    () =>
      watchForUpdates((apply) =>
        snack(t('app.newVersion'), { label: t('app.reload'), onClick: apply }, { persist: true }),
      ),
    [snack, t],
  )
  return null
}
