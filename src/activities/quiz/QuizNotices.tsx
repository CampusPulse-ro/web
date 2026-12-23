import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSnackbar } from '../../components/snackbarContext'
import { useWorkspace } from '../../workspace/context'
import { cmRef } from '../refs'
import { onEndedElsewhere, resumeAttempts } from './keeping'

/** Says how a quiz attempt ended while the student was elsewhere in the app, and takes care of the
 * ones that were running when the page was closed. */
export function QuizNotices() {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const { open } = useWorkspace()
  useEffect(
    () =>
      onEndedElsewhere(({ cmid, name, how, unsent }) => {
        const missing = { name, count: unsent.length, numbers: unsent.join(', ') }
        const words =
          how === 'elsewhere'
            ? t('quiz.away.elsewhere', missing)
            : how !== 'grace' && unsent.length > 0
              ? t('quiz.away.unsent', missing)
              : t(`quiz.away.${how}`, { name })
        snack(words, { label: t('quiz.away.look'), onClick: () => open(cmRef(cmid)) })
      }),
    [snack, t, open],
  )
  useEffect(() => resumeAttempts(), [])
  return null
}
