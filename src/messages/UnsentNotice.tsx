import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSnackbar } from '../components/snackbarContext'
import { useWorkspace } from '../workspace/context'
import { isShown } from './shown'
import { onNotSent, resumeOutbox } from './outbox'

/** Says that a message didn't go, wherever the student is by then, unless its conversation is on
 * screen and says it itself; and looks after what a closed page was still sending. */
export function UnsentNotice() {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const { open } = useWorkspace()
  useEffect(
    () =>
      onNotSent((to) => {
        if (isShown(to.ref)) return
        snack(t('msg.notSentTo', { name: to.name }), {
          label: t('msg.look'),
          onClick: () => open(to.ref),
        })
      }),
    [snack, t, open],
  )
  useEffect(() => resumeOutbox(), [])
  return null
}
