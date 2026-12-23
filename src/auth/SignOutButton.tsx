import { useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/Button'
import { Icon, type IconName } from '../components/Icon'
import { Modal, ModalActions } from '../components/Modal'
import { useAuth } from './context'
import { unsentWork, type Unsent } from './unsent'

/** Signs out; with work that only this browser has, asks first and names it. `link`: its words, for one
 * that stands in a text. */
export function SignOutButton({
  link,
  ...props
}: Omit<ComponentProps<typeof Button>, 'onClick' | 'children'> & { link?: string }) {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const [unsent, setUnsent] = useState<Unsent | null>(null)
  const [asking, setAsking] = useState(false)

  const ask = async () => {
    const work = await unsentWork()
    if (!work) return void signOut()
    setUnsent(work)
    setAsking(true)
  }

  // A running quiz alone isn't lost: only its last answers may be.
  const onlyQuiz =
    !!unsent &&
    !unsent.handIns.length &&
    !unsent.questionnaires.length &&
    unsent.messages === 0 &&
    unsent.drafts === 0

  return (
    <>
      {link ? (
        <button type="button" className="cp-link" onClick={() => void ask()}>
          {link}
        </button>
      ) : (
        <Button icon="logout" {...props} onClick={() => void ask()}>
          {t('auth.signOut')}
        </Button>
      )}
      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        variant="dialog"
        icon="logout"
        title={onlyQuiz ? t('auth.leaving.titleQuiz') : t('auth.leaving.title')}
        description={onlyQuiz ? undefined : t('auth.leaving.body')}
      >
        {unsent && <UnsentList unsent={unsent} />}
        <ModalActions>
          <Button onClick={() => setAsking(false)} data-autofocus>
            {t('auth.leaving.stay')}
          </Button>
          <Button variant="danger" onClick={() => void signOut()}>
            {t('auth.signOut')}
          </Button>
        </ModalActions>
      </Modal>
    </>
  )
}

function UnsentList({ unsent }: { unsent: Unsent }) {
  const { t } = useTranslation()
  const { quizzes, handIns, questionnaires, messages, drafts } = unsent
  const lines: { icon: IconName; text: string }[] = []
  for (const name of quizzes) lines.push({ icon: 'quiz', text: t('auth.leaving.quiz', { name }) })
  for (const name of handIns)
    lines.push({
      icon: 'upload',
      text: name === null ? t('auth.leaving.handInUnnamed') : t('auth.leaving.handIn', { name }),
    })
  for (const name of questionnaires)
    lines.push({ icon: 'rateReview', text: t('auth.leaving.questionnaire', { name }) })
  if (messages > 0)
    lines.push({ icon: 'send', text: t('auth.leaving.messages', { count: messages }) })
  if (drafts > 0) lines.push({ icon: 'edit', text: t('auth.leaving.drafts', { count: drafts }) })
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {lines.map(({ icon, text }, index) => (
        <li key={index} className="flex items-start gap-3 text-body-m">
          <Icon name={icon} size={20} className="mt-0.5 flex-none text-on-surface-variant" />
          <span className="min-w-0 break-words">{text}</span>
        </li>
      ))}
    </ul>
  )
}
