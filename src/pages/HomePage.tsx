import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { ShapeBadge, SubjectAvatar } from '../components/Shape'
import { buttonClasses } from '../components/styles'
import type { ShapeName } from '../design/shapes'

const features: {
  icon: IconName
  shape: ShapeName
  key: 'timetable' | 'exams' | 'map' | 'campusVirtual'
}[] = [
  { icon: 'calendarViewWeek', shape: 'cookie9', key: 'timetable' },
  { icon: 'school', shape: 'clover4', key: 'exams' },
  { icon: 'locationOn', shape: 'gem', key: 'map' },
  { icon: 'menuBook', shape: 'sunny', key: 'campusVirtual' },
]

/** The landing page: what CampusPulse is, the way into the web app, and a look at it. */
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

      {/* Features */}
      <section
        aria-label={t('home.featuresTitle')}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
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
              <h2 className="m-0 text-title-l">{t(`home.features.${feature.key}.title`)}</h2>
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
          {/* Today's schedule */}
          <div className="flex flex-col gap-4 rounded-xl-inc bg-surface-container-low p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="m-0 text-title-m">{t('home.preview.todayScheduleTitle')}</h3>
                <p className="m-0 text-body-s text-on-surface-variant">
                  {t('home.preview.todayScheduleMeta')}
                </p>
              </div>
              <span className="cp-chip cp-chip--small">{t('home.preview.groupBadge')}</span>
            </div>

            <div className="flex flex-col gap-3 rounded-xl bg-surface-container-high p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-label-l font-bold text-live">
                  <span className="cp-live-dot" />
                  {t('home.preview.statusNowWithTime')}
                </span>
                <span className="cp-chip cp-chip--small bg-live-quiet text-on-live-quiet">
                  {t('home.preview.msaType')}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <SubjectAvatar
                  short={t('home.preview.msaShort')}
                  tone={6}
                  shape="cookie6"
                  size={44}
                />
                <h4 className="m-0 text-title-m">{t('home.preview.msaTitle')}</h4>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-body-m text-on-surface-variant">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="locationOn" size={18} />
                  {t('home.preview.msaRoom')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="person" size={18} />
                  {t('home.preview.msaTeacher')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-xl bg-surface-container p-4">
              <SubjectAvatar
                short={t('home.preview.dsaShort')}
                tone={4}
                shape="pentagon"
                size={40}
              />
              <div className="min-w-0 flex-1">
                <p className="m-0 text-label-l text-on-surface-variant">
                  {t('home.preview.statusNextWithTime')}
                </p>
                <h4 className="m-0 text-body-l">{t('home.preview.dsaTitle')}</h4>
                <p className="m-0 flex items-center gap-1 text-body-s text-on-surface-variant">
                  <Icon name="locationOn" size={14} />
                  {t('home.preview.dsaRoom')}
                </p>
              </div>
              <span className="cp-chip cp-chip--small">{t('home.preview.dsaType')}</span>
            </div>
          </div>

          {/* Deadlines and campus */}
          <div className="flex flex-col justify-between gap-4 rounded-xl-inc bg-surface-container-low p-5 sm:p-6">
            <div className="flex flex-col gap-4">
              <h3 className="m-0 text-title-m">{t('home.preview.insightsTitle')}</h3>
              <ul className="cp-list">
                <li className="cp-item cp-item--three bg-surface-container-high">
                  <SubjectAvatar short={t('home.preview.msaShort')} tone={6} shape="cookie6" />
                  <span className="cp-item-body">
                    <span className="text-body-l">{t('home.preview.deadlineItem')}</span>
                    <span className="text-body-m text-on-surface-variant">
                      {t('home.preview.deadlineTitle')}
                    </span>
                  </span>
                  <span className="cp-item-trail text-label-l font-bold">
                    {t('home.preview.deadlineTime')}
                  </span>
                </li>
                <li className="cp-item cp-item--three bg-surface-container-high">
                  <span className="grid size-10 flex-none place-items-center rounded-full bg-surface-container-highest text-on-surface-variant">
                    <Icon name="menuBook" size={20} />
                  </span>
                  <span className="cp-item-body">
                    <span className="text-body-l">{t('home.preview.studySpaceItem')}</span>
                    <span className="text-body-m text-on-surface-variant">
                      {t('home.preview.studySpaceTitle')}
                    </span>
                    <span className="mt-1 text-body-s text-success sm:hidden">
                      {t('home.preview.studySpaceCrowd')}
                    </span>
                  </span>
                  <span className="cp-chip cp-chip--small bg-success-container text-on-success-container max-sm:hidden">
                    {t('home.preview.studySpaceCrowd')}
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
