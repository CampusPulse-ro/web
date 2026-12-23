import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Modal, ModalActions } from '../../components/Modal'
import { useFinalStep } from './useFinalStep'

/** Submitting can't be undone, so it is confirmed twice (§6.4 Finish): what is being submitted, then that
 * it is final. */
export function SubmitDialog({
  step,
  onStep,
  busy,
  onSubmit,
  first,
  refused = [],
}: {
  /** 0: closed. */
  step: 0 | 1 | 2
  onStep: (step: 0 | 1 | 2) => void
  busy: boolean
  onSubmit: () => void
  /** What the first step says about the answers, as far as it is known. */
  first?: string
  /** The numbers of the questions whose answers Campus Virtual doesn't take. */
  refused?: string[]
}) {
  const { t } = useTranslation()
  const confirm = useFinalStep(step === 2, onSubmit)
  return (
    <Modal
      open={step > 0}
      onClose={() => !busy && onStep(0)}
      title={step === 1 ? t('quiz.submit.title') : t('quiz.submit.finalTitle')}
      icon="upload"
      variant="dialog"
      busy={busy}
    >
      <p className="m-0 text-body-m text-on-surface-variant">
        {(step === 1 && first) || t('quiz.submit.final')}
        {refused.length > 0 &&
          ` ${t('quiz.submit.refused', { count: refused.length, numbers: refused.join(', ') })}`}
      </p>
      <ModalActions>
        {step === 1 ? (
          <>
            <Button variant="text" data-autofocus onClick={() => onStep(0)}>
              {t('quiz.submit.back')}
            </Button>
            <Button onClick={() => onStep(2)}>{t('quiz.submit.continue')}</Button>
          </>
        ) : (
          <>
            <Button variant="text" data-autofocus disabled={busy} onClick={() => onStep(1)}>
              {t('quiz.submit.backStep')}
            </Button>
            <Button icon="upload" loading={busy} onClick={confirm}>
              {t('quiz.submit.submit')}
            </Button>
          </>
        )}
      </ModalActions>
    </Modal>
  )
}
