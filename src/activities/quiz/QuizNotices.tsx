import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Modal, ModalActions } from '../../components/Modal'
import { useSnackbar } from '../../components/snackbarContext'
import { useWorkspace } from '../../workspace/context'
import { cmRef } from '../refs'
import { forgetEnded, hasToBeRead, useEndedToRead, type Ended } from './ended'
import { onEndedElsewhere, resumeAttempts } from './keeping'

/** Says how a quiz attempt ended while the student was elsewhere in the app, and takes care of the
 * ones that were running when the page was closed. */
export function QuizNotices() {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const { open } = useWorkspace()
  useEffect(
    () =>
      onEndedElsewhere((ended) => {
        const { cmid, name, how } = ended
        // The dialog's.
        if (hasToBeRead(ended) || how === 'elsewhere') return
        snack(t(`quiz.away.${how}`, { name }), {
          label: t('quiz.away.look'),
          onClick: () => open(cmRef(cmid)),
        })
      }),
    [snack, t, open],
  )
  useEffect(() => resumeAttempts(), [])
  return <EndedDialog />
}

/** An attempt that doesn't count, or whose last answers may be missing: said wherever the student is, until
 * they have read it. */
function EndedDialog() {
  const { t } = useTranslation()
  const { open } = useWorkspace()
  const ended = useEndedToRead()
  // What it says stays while it closes.
  const [last, setLast] = useState<Ended | null>(null)
  if (ended && ended !== last) setLast(ended)
  if (!last) return null
  const { cmid, name, how, unsent } = last
  const isLost = how === 'abandoned'
  const missing = { count: unsent.length, numbers: unsent.join(', ') }
  const read = () => forgetEnded(cmid)
  return (
    <Modal
      open={ended !== null}
      onClose={read}
      variant="dialog"
      icon="warning"
      iconTone="error"
      title={t(
        isLost
          ? 'quiz.ended.abandoned'
          : how === 'unknown'
            ? 'quiz.ended.over'
            : 'quiz.ended.submitted',
      )}
    >
      <p className="m-0 text-body-m">
        {t(isLost ? 'quiz.ended.awayAbandoned' : 'quiz.ended.away', { name })}
        {unsent.length > 0 && ` ${t('quiz.ended.missing', missing)}`}
      </p>
      <ModalActions>
        <Button variant="text" onClick={read}>
          {t('common.close')}
        </Button>
        <Button
          data-autofocus
          onClick={() => {
            read()
            open(cmRef(cmid))
          }}
        >
          {t('quiz.ended.open')}
        </Button>
      </ModalActions>
    </Modal>
  )
}
