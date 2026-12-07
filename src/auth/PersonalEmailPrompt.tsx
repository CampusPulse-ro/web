import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Me } from '../api/client'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { Reveal } from '../components/Reveal'
import { ShapeBadge } from '../components/Shape'
import { ChangeEmail } from './ChangeEmail'
import { usePersonalEmailPrompt } from './personalEmailState'
import { updateUser } from './session'

export interface PersonalEmailPromptProps {
  user: Me
  /** The negative top margin that takes back the page's gap while closed (`Reveal`). */
  closedClassName: string
  /** Links UPT, offered by the dialog when that saves a code to the UPT mail. */
  onLinkUpt: () => void
  /** `h3` inside a section that has its own `h2`. */
  headingLevel?: 'h2' | 'h3'
}

/**
 * "Where should we send your sign-in codes?" (#74): after a sign-in made the account with a UPT
 * email (`isNew && user.emailIsUpt`, mostly "Continue with UPT"), on the dashboard and the account page until the student adds a personal address or dismisses it
 * (then it stays dismissed for that account). Adding one changes the account's email; the card
 * then says where the codes go now, until closed.
 */
export function PersonalEmailPrompt({
  user,
  closedClassName,
  onLinkUpt,
  headingLevel: Heading = 'h2',
}: PersonalEmailPromptProps) {
  const { t } = useTranslation()
  const prompt = usePersonalEmailPrompt(user)
  const [changing, setChanging] = useState(false)
  // The address it was changed to: the card says so until closed (and keeps saying it while closing).
  const [changedTo, setChangedTo] = useState<string | null>(null)
  const [doneShown, setDoneShown] = useState(false)
  const titleId = useId()
  // The button that opened the dialog is gone with the question: focus the confirmation instead.
  const doneRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (doneShown) doneRef.current?.focus()
  }, [doneShown])

  return (
    <>
      <Reveal show={prompt.show || doneShown} closedClassName={closedClassName}>
        {changedTo !== null ? (
          <div ref={doneRef} tabIndex={-1} className="outline-none">
            <Banner
              tone="success"
              role="status"
              dismissLabel={t('personalEmail.close')}
              onDismiss={() => setDoneShown(false)}
            >
              {t('personalEmail.done', { email: changedTo })}
            </Banner>
          </div>
        ) : (
          <section
            aria-labelledby={titleId}
            className="@container rounded-xl bg-surface-container-high p-5"
          >
            <div className="flex flex-col gap-4 @md:flex-row @md:items-start">
              <ShapeBadge shape="cookie6" size={48} fill="var(--color-primary-container)">
                <Icon name="mail" className="text-on-primary-container" />
              </ShapeBadge>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Heading id={titleId} className="m-0 text-title-m text-on-surface">
                  {t('personalEmail.title')}
                </Heading>
                <p className="m-0 max-w-prose text-body-m text-on-surface-variant">
                  {t('personalEmail.body')}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="sm" icon="add" onClick={() => setChanging(true)}>
                    {t('personalEmail.add')}
                  </Button>
                  <Button size="sm" variant="text" onClick={prompt.dismiss}>
                    {t('personalEmail.dismiss')}
                  </Button>
                </div>
              </div>
            </div>
          </section>
        )}
      </Reveal>
      <ChangeEmail
        user={user}
        open={changing}
        onClose={() => setChanging(false)}
        onChanged={(me) => {
          updateUser(me)
          setChangedTo(me.email ?? '')
          setDoneShown(true)
        }}
        personal
        onLinkUpt={onLinkUpt}
      />
    </>
  )
}
