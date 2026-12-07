import { useTranslation } from 'react-i18next'
import { Banner } from '../components/Banner'

export function PrivacyPage() {
  const { t } = useTranslation()
  return (
    <section className="mx-auto flex max-w-170 flex-col gap-6">
      <title>{t('pageTitle', { page: t('privacy.title') })}</title>
      <h1 className="m-0 text-headline-m">{t('privacy.title')}</h1>
      <Banner tone="info">{t('draftNotice')}</Banner>
      <p className="m-0 text-body-l text-on-surface-variant">{t('privacy.body')}</p>
    </section>
  )
}
