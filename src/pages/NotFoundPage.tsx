import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'

export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <>
      <title>{t('pageTitle', { page: t('notFound.title') })}</title>
      <EmptyState icon="search" shape="puffy" headingLevel="h1" title={t('notFound.title')}>
        {/* t={t}: the same t (and key types) as the rest of the component. */}
        <Trans
          t={t}
          i18nKey="notFound.body"
          components={{ home: <Link to="/" className="cp-link" /> }}
        />
      </EmptyState>
    </>
  )
}
