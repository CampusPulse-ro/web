import { useTranslation } from 'react-i18next'
import { Banner } from '../components/Banner'
import type { IconName } from '../components/Icon'
import { List, ListItem, SectionTitle } from '../components/List'

/** What happens to the Campus Virtual access key, one row each (CampusPulse-ro/api#86). */
const campusVirtualFacts: { key: 'kept' | 'encrypted' | 'used' | 'deleted'; icon: IconName }[] = [
  { key: 'kept', icon: 'key' },
  { key: 'encrypted', icon: 'lock' },
  { key: 'used', icon: 'checklist' },
  { key: 'deleted', icon: 'delete' },
]

export function PrivacyPage() {
  const { t } = useTranslation()
  return (
    <section className="mx-auto flex max-w-170 flex-col gap-6">
      <title>{t('pageTitle', { page: t('privacy.title') })}</title>
      <h1 className="m-0 text-headline-m">{t('privacy.title')}</h1>
      <Banner tone="info">{t('draftNotice')}</Banner>
      <p className="m-0 text-body-l text-on-surface-variant">{t('privacy.body')}</p>

      <section aria-labelledby="privacy-campus-virtual">
        <SectionTitle id="privacy-campus-virtual">{t('privacy.campusVirtual.title')}</SectionTitle>
        <p className="m-0 px-1 pb-4 text-body-l text-on-surface-variant">
          {t('privacy.campusVirtual.intro')}
        </p>
        <List>
          {campusVirtualFacts.map((fact) => (
            <ListItem
              key={fact.key}
              icon={fact.icon}
              headline={t(`privacy.campusVirtual.${fact.key}.title`)}
              supporting={t(`privacy.campusVirtual.${fact.key}.body`)}
            />
          ))}
        </List>
      </section>

      <section aria-labelledby="privacy-staff-emails">
        <SectionTitle id="privacy-staff-emails">{t('privacy.staffEmails.title')}</SectionTitle>
        <p className="m-0 px-1 text-body-l text-on-surface-variant">
          {t('privacy.staffEmails.body')}
        </p>
      </section>
    </section>
  )
}
