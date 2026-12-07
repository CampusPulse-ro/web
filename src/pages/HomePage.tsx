import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { ShapeBadge, SubjectAvatar } from '../components/Shape'
import { buttonClasses } from '../components/styles'
import type { ShapeName } from '../design/shapes'

type Feature = 'timetable' | 'rooms' | 'deadlines' | 'courses' | 'reminders' | 'messages'

const features: { icon: IconName; shape: ShapeName; key: Feature; coming?: boolean }[] = [
  { icon: 'calendarViewWeek', shape: 'cookie9', key: 'timetable' },
  { icon: 'locationOn', shape: 'gem', key: 'rooms' },
  { icon: 'assignment', shape: 'clover4', key: 'deadlines' },
  { icon: 'menuBook', shape: 'sunny', key: 'courses' },
  { icon: 'notificationsActive', shape: 'pentagon', key: 'reminders' },
  { icon: 'mail', shape: 'cookie6', key: 'messages', coming: true },
]

/** The landing page: what CampusPulse is now, the way into the web app, and a look at it. */
export function HomePage() {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-16 sm:gap-24">
      <title>{t('app.name')}</title>
      {/* Hero */}
      <section className="flex flex-col items-start gap-5 pt-2 sm:pt-8">
        <span className="text-label-l text-primary">{t('home.overline')}</span>
        <h1 className="m-0 max-w-3xl text-display-s sm:text-display-m">{t('home.tagline')}</h1>
        <p className="m-0 max-w-2xl text-body-l text-on-surface-variant">{t('home.pitch')}</p>

        <div className="mt-3 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Link to="/today" className={buttonClasses('filled', 'lg')}>
            {t('home.openWebApp')}
            <Icon name="chevronRight" size={20} />
          </Link>
          <span className="cp-chip cp-chip--dashed h-14 justify-center rounded-full px-7 select-none">
            {t('home.googlePlayComingSoon')}
          </span>
        </div>

        <p className="m-0 text-body-s text-on-surface-variant">{t('home.notice')}</p>
      </section>

      {/* What it does */}
      <section
        aria-label={t('home.featuresTitle')}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {features.map((feature) => (
          <article
            key={feature.key}
            className="flex items-start gap-4 rounded-xl-inc bg-surface-container p-5 sm:flex-col sm:gap-3 sm:p-6"
          >
            <ShapeBadge shape={feature.shape} size={56} fill="var(--color-primary-container)">
              <Icon name={feature.icon} className="text-on-primary-container" />
            </ShapeBadge>
            <div className="flex flex-col gap-1 sm:mt-2 sm:gap-3">
              <h2 className="m-0 flex flex-wrap items-center gap-2 text-title-l">
                {t(`home.features.${feature.key}.title`)}
                {feature.coming && (
                  <span className="cp-chip cp-chip--small cp-chip--dashed">{t('home.coming')}</span>
                )}
              </h2>
              <p className="m-0 text-body-m text-on-surface-variant">
                {t(`home.features.${feature.key}.description`)}
              </p>
            </div>
          </article>
        ))}
      </section>

      {/* A look at the app */}
      <section className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <span className="text-label-l text-primary">{t('home.preview.overline')}</span>
          <h2 className="m-0 text-headline-m">{t('home.preview.title')}</h2>
          <p className="m-0 max-w-2xl text-body-l text-on-surface-variant">
            {t('home.preview.subtitle')}
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Today: a picture of the app, not content to read out */}
          <div
            aria-hidden="true"
            className="flex flex-col gap-4 rounded-xl-inc bg-surface-container-low p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="m-0 text-title-m">{t('home.preview.todayTitle')}</h3>
                <p className="m-0 text-body-s text-on-surface-variant">
                  {t('home.preview.todayMeta')}
                </p>
              </div>
              <span className="cp-chip cp-chip--small">{t('home.preview.groupBadge')}</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl bg-surface-container-high p-5">
              <span className="flex items-center gap-2 text-label-l font-bold text-live">
                <span className="cp-live-dot" />
                {t('home.preview.nowLabel')}
              </span>
              <p className="m-0 text-headline-l font-semibold font-narrow tabular-nums">
                {t('home.preview.nowRoom')}
              </p>
              <p className="m-0 flex flex-wrap items-center gap-x-3 text-body-m text-on-surface-variant">
                {t('home.preview.nowPlace')}
                <span className="inline-flex items-center gap-1 text-label-l text-primary">
                  <Icon name="directions" size={16} />
                  {t('home.preview.directions')}
                </span>
              </p>
              <div className="mt-2 flex items-center gap-3">
                <SubjectAvatar
                  short={t('home.preview.nowShort')}
                  tone={6}
                  shape="cookie6"
                  size={44}
                />
                <div className="min-w-0">
                  <h4 className="m-0 text-title-m">{t('home.preview.nowSubject')}</h4>
                  <p className="m-0 text-body-m text-on-surface-variant">
                    {t('home.preview.nowKind')}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-xl bg-surface-container p-4">
              <SubjectAvatar short={t('home.preview.nextShort')} tone={2} shape="pentagon" />
              <div className="min-w-0 flex-1">
                <p className="m-0 text-label-l text-on-surface-variant">
                  {t('home.preview.nextLabel')}
                </p>
                <h4 className="m-0 text-body-l">{t('home.preview.nextSubject')}</h4>
                <p className="m-0 flex items-center gap-1 text-body-s text-on-surface-variant">
                  <Icon name="locationOn" size={14} />
                  {t('home.preview.nextRoom')}
                </p>
              </div>
              <span className="cp-chip cp-chip--small">{t('home.preview.nextKind')}</span>
            </div>
          </div>

          {/* Due soon */}
          <div className="flex flex-col justify-between gap-4 rounded-xl-inc bg-surface-container-low p-5 sm:p-6">
            <div aria-hidden="true" className="flex flex-col gap-4">
              <h3 className="m-0 text-title-m">{t('home.preview.dueTitle')}</h3>
              <ul className="cp-list">
                <li className="cp-item cp-item--three bg-surface-container-high">
                  <SubjectAvatar short={t('home.preview.nowShort')} tone={6} shape="cookie6" />
                  <span className="cp-item-body">
                    <span className="text-body-l">{t('home.preview.due1Title')}</span>
                    <span className="text-body-m text-on-surface-variant">
                      {t('home.preview.due1Meta')}
                    </span>
                  </span>
                  <span className="cp-item-trail text-label-l font-bold">
                    {t('home.preview.due1When')}
                  </span>
                </li>
                <li className="cp-item cp-item--three bg-surface-container-high">
                  <span className="grid size-10 flex-none place-items-center rounded-full bg-surface-container-highest text-on-surface-variant">
                    <Icon name="checklist" size={20} />
                  </span>
                  <span className="cp-item-body">
                    <span className="text-body-l">{t('home.preview.due2Title')}</span>
                    <span className="text-body-m text-on-surface-variant">
                      {t('home.preview.due2Meta')}
                    </span>
                  </span>
                  <span className="cp-item-trail text-label-l font-bold">
                    {t('home.preview.due2When')}
                  </span>
                </li>
              </ul>
            </div>
            <Link to="/today" className={`${buttonClasses('tonal', 'lg')} justify-between`}>
              {t('home.preview.exploreAppCta')}
              <Icon name="chevronRight" size={20} />
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
