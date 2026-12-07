import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { DeleteAccount } from '../components/DeleteAccount'
import type { IconName } from '../components/Icon'
import { List, ListItem, SectionTitle } from '../components/List'
import { buttonClasses } from '../components/styles'

const contactEmail = 'campuspulse@thorsp.net'
const deletedItems: {
  key: 'account' | 'methods' | 'campusVirtual' | 'sessions' | 'deadlines' | 'settings' | 'devices'
  icon: IconName
}[] = [
  { key: 'account', icon: 'person' },
  { key: 'methods', icon: 'link' },
  { key: 'campusVirtual', icon: 'key' },
  { key: 'sessions', icon: 'logout' },
  { key: 'deadlines', icon: 'checklist' },
  { key: 'settings', icon: 'groups' },
  { key: 'devices', icon: 'notificationsActive' },
]

/**
 * How to delete a CampusPulse account and what goes (Google Play links here). A signed-in student
 * can delete it right here; signed out, they sign in first or write to us.
 */
export function AccountDeletionPage() {
  const { t } = useTranslation()
  const { user, signedOutReason, clearSignedOutReason } = useAuth()

  return (
    <section className="mx-auto flex max-w-170 flex-col">
      <title>{t('pageTitle', { page: t('accountDeletion.title') })}</title>
      <header className="flex flex-col gap-2 pb-4">
        <h1 className="m-0 text-headline-m">{t('accountDeletion.title')}</h1>
        <p className="m-0 text-body-l text-on-surface-variant">{t('accountDeletion.intro')}</p>
      </header>

      {signedOutReason === 'accountDeleted' && (
        <Banner
          tone="success"
          role="status"
          className="mb-2"
          dismissLabel={t('common.dismiss')}
          onDismiss={clearSignedOutReason}
        >
          {t('accountDeletion.done')}
        </Banner>
      )}

      <section aria-labelledby="deletion-what">
        <SectionTitle id="deletion-what">{t('accountDeletion.whatTitle')}</SectionTitle>
        <List>
          {deletedItems.map((item) => (
            <ListItem
              key={item.key}
              icon={item.icon}
              headline={t(`accountDeletion.what.${item.key}`)}
            />
          ))}
        </List>
        <p className="m-0 px-1 pt-3 text-body-m text-on-surface-variant">
          {t('accountDeletion.campusVirtual')}
        </p>
      </section>

      <section aria-labelledby="deletion-kept">
        <SectionTitle id="deletion-kept">{t('accountDeletion.keptTitle')}</SectionTitle>
        <p className="m-0 px-1 text-body-l text-on-surface-variant">{t('accountDeletion.kept')}</p>
      </section>

      <section aria-labelledby="deletion-how" className="flex flex-col gap-4">
        <SectionTitle id="deletion-how">{t('accountDeletion.howTitle')}</SectionTitle>
        {user ? (
          <>
            <p className="m-0 px-1 text-body-l text-on-surface-variant">
              <Trans
                t={t}
                i18nKey="accountDeletion.signedInAs"
                values={{ name: user.email ?? user.displayName }}
                components={{
                  name: <Breakable as="strong" className="font-semibold text-on-surface" />,
                }}
              />
            </p>
            <DeleteAccount user={user} />
          </>
        ) : (
          <>
            <p className="m-0 px-1 text-body-l text-on-surface-variant">
              {t('accountDeletion.signInFirst')}
            </p>
            <Link
              to="/sign-in?next=/account-deletion"
              className={`${buttonClasses('tonal')} w-fit`}
            >
              {t('auth.signIn')}
            </Link>
          </>
        )}
        <p className="m-0 px-1 text-body-m text-on-surface-variant">
          <Trans
            t={t}
            i18nKey="accountDeletion.contact"
            values={{ email: contactEmail }}
            components={{ mail: <a href={`mailto:${contactEmail}`} className="cp-link" /> }}
          />
        </p>
      </section>
    </section>
  )
}
