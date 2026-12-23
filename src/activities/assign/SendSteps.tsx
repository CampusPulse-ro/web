import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { focusArrival } from '../../components/arrival'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { LinearProgress } from '../../components/LinearProgress'
import { LoadingIndicator } from '../../components/Shape'
import { VisuallyHidden } from '../../components/VisuallyHidden'
import { useBytes } from '../../i18n/bytes'
import type { Sending } from './send'

type Step = 'upload' | 'handIn' | 'check'

/**
 * Sending, in three visible steps (spec 05 §5.7): uploading (a real percentage; Stop changes
 * nothing on Campus Virtual), handing in (Campus Virtual has the files: no stopping), checking
 * what Campus Virtual has. A list with the current step marked; the percentage is a progress bar.
 */
export function SendSteps({ sending, onStop }: { sending: Sending; onStop: () => void }) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const current: Step =
    sending.phase === 'uploading' ? 'upload' : sending.phase === 'handing' ? 'handIn' : 'check'
  const steps: Step[] =
    sending.phase === 'handing' && sending.count === 0
      ? ['handIn', 'check']
      : ['upload', 'handIn', 'check']
  const order = steps.indexOf(current)
  const label = (step: Step) =>
    step === 'upload'
      ? sending.phase === 'uploading' && sending.total > 0
        ? t('assign.step.uploadingOf', {
            done: bytes(sending.loaded),
            total: bytes(sending.total),
          })
        : t('assign.step.upload')
      : step === 'handIn'
        ? t('assign.step.handIn')
        : t('assign.step.check')

  const saying = t(`assign.step.${current}`)

  // The button that sent it, in a dialog or on the card, is gone.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => focusArrival(() => box.current), [])

  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      {/* Each step once: as a live region, the whole list was read out at every percent. */}
      <VisuallyHidden live>{saying}</VisuallyHidden>
      <p className="m-0 flex items-center gap-3 text-title-m">
        <LoadingIndicator size={32} />
        {t('assign.step.title')}
      </p>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {steps.map((step, index) => (
          <li
            key={step}
            aria-current={index === order ? 'step' : undefined}
            className={`flex items-center gap-2 text-body-m ${
              index > order ? 'text-on-surface-variant' : ''
            }`}
          >
            <span className="grid size-5 place-items-center">
              {index < order ? (
                <Icon name="check" size={18} className="text-success" />
              ) : index === order ? (
                <span className="size-2.5 rounded-full bg-primary" />
              ) : (
                <span className="size-2.5 rounded-full border-2 border-outline" />
              )}
            </span>
            {label(step)}
          </li>
        ))}
      </ol>
      {sending.phase === 'uploading' && (
        <div className="flex items-center gap-3">
          <LinearProgress
            value={sending.total > 0 ? sending.loaded / sending.total : null}
            label={t('assign.step.upload')}
          />
          <Button variant="text" size="sm" icon="stopCircle" onClick={onStop}>
            {t('assign.stop')}
          </Button>
        </div>
      )}
    </div>
  )
}
