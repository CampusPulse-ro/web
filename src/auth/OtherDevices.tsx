import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSignOutOthers } from '../api/useAccount'
import { Button } from '../components/Button'
import { ListItem } from '../components/List'
import { Modal, ModalActions } from '../components/Modal'
import { useSnackbar } from '../components/snackbarContext'
import { useWaitMessage } from './codeFlow'

/** Signs the account out everywhere but here, after a confirmation: the way out for someone who
 * stayed signed in on a lab computer, or lost a phone. */
export function OtherDevices() {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  const signOut = useSignOutOthers()
  const [asking, setAsking] = useState(false)

  const confirm = () =>
    signOut.mutate(undefined, {
      onSuccess: (count) =>
        snack(count > 0 ? t('account.devices.done', { count }) : t('account.devices.none')),
      onError: (error) => snack(waitMessage(error) ?? t('account.devices.failed')),
      onSettled: () => setAsking(false),
    })

  return (
    <>
      <ListItem
        icon="logout"
        headline={t('account.devices.title')}
        supporting={t('account.devices.why')}
        onClick={() => setAsking(true)}
      />
      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        busy={signOut.isPending}
        variant="dialog"
        icon="logout"
        title={t('account.devices.confirmTitle')}
        description={t('account.devices.confirmBody')}
      >
        <ModalActions>
          <Button
            variant="text"
            onClick={() => setAsking(false)}
            disabled={signOut.isPending}
            data-autofocus
          >
            {t('account.upt.cancel')}
          </Button>
          <Button loading={signOut.isPending} onClick={confirm}>
            {t('account.devices.confirm')}
          </Button>
        </ModalActions>
      </Modal>
    </>
  )
}
