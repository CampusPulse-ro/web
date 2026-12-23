import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'

/**
 * Campus Virtual has another text than the one the student's was started from (they wrote on
 * another device, or days ago). Handing in would replace it, so it is shown and they choose.
 */
export function TextElsewhere({
  text,
  since,
  onKeep,
  onTake,
}: {
  /** The one on Campus Virtual. */
  text: string
  /** When it was saved there. */
  since: string | null
  /** The student's own is to replace it. */
  onKeep: () => void
  /** They go on with that one. */
  onTake: () => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-lg bg-secondary-container p-3 text-on-secondary-container"
    >
      <h4 id={titleId} className="m-0 text-title-s">
        {t('assign.elsewhere.title')}
      </h4>
      <p className="m-0 text-body-m">
        {since ? t('assign.elsewhere.since', { date: since }) : t('assign.elsewhere.body')}
      </p>
      {/* Focusable: a long one scrolls, from the keyboard too. */}
      <p
        tabIndex={0}
        className="m-0 max-h-40 overflow-y-auto rounded-md bg-surface-container-high p-3 text-body-m whitespace-pre-line text-on-surface"
      >
        {text.trim() ? text : t('assign.elsewhere.empty')}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="text" size="sm" onClick={onTake}>
          {t('assign.elsewhere.take')}
        </Button>
        <Button variant="filled" size="sm" onClick={onKeep}>
          {t('assign.elsewhere.keep')}
        </Button>
      </div>
    </section>
  )
}
