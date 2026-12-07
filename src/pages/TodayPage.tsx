import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useDeadlines } from '../api/useDeadlines'
import { useAuth } from '../auth'
import { PersonalEmailPrompt } from '../auth/PersonalEmailPrompt'
import { AccountButton } from '../components/AccountButton'
import { DueSoon } from '../components/DueSoon'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { LinkUptNudge } from '../components/LinkUptNudge'
import { TwoPanes } from '../components/Pane'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { ShapeBadge } from '../components/Shape'
import { TopAppBar } from '../components/TopAppBar'
import { useWindowClass } from '../design/media'
import { useDateTimeFormat, useMinute } from '../i18n/format'

/**
 * Today: the date, what's due soon (the student's own deadlines) and the prompts that matter now
 * (a personal email after a UPT sign-in, linking UPT). The timetable joins it with setup (#32, #33);
 * until then a card says so. Expanded windows: Today beside the week, as prototype D lays it out.
 */
export function TodayPage() {
  const { t } = useTranslation()
  const { user, linkUpt } = useAuth()
  const { compact, expanded } = useWindowClass()
  const navigate = useNavigate()
  const deadlines = useDeadlines()
  const format = useDateTimeFormat()
  const now = useMinute()

  const today = (
    <>
      <TopAppBar
        large={compact}
        title={format.custom(now, { weekday: 'long', day: 'numeric', month: 'long' })}
        smallTitle={t('nav.today')}
        subtitle={t('today.subtitle')}
        actions={compact ? <AccountButton /> : undefined}
      />
      <div className="flex flex-col gap-4 px-4 pb-8">
        {user && (
          <PersonalEmailPrompt
            user={user}
            closedClassName="-mt-4"
            // Profile shows how linking goes (the Microsoft window, then the outcome).
            onLinkUpt={() => {
              void linkUpt()
              navigate('/profile')
            }}
          />
        )}
        {user && <LinkUptNudge user={user} />}
        <SavedDataNotice query={deadlines} />
        {!expanded && (
          <section
            aria-labelledby="timetable-coming"
            className="flex flex-col items-start gap-3 rounded-xl-inc bg-surface-container p-6"
          >
            <ShapeBadge shape="softBurst" size={56} fill="var(--color-primary-container)">
              <Icon name="calendarViewWeek" className="text-on-primary-container" />
            </ShapeBadge>
            <h2 id="timetable-coming" className="m-0 mt-1 text-title-l">
              {t('timetable.comingTitle')}
            </h2>
            <p className="m-0 text-body-m text-on-surface-variant">{t('timetable.comingBody')}</p>
          </section>
        )}
        <DueSoon onOpen={() => navigate('/deadlines')} />
      </div>
    </>
  )

  return (
    <>
      <title>{t('pageTitle', { page: t('nav.today') })}</title>
      {expanded ? (
        <TwoPanes side={today}>
          <TopAppBar large={false} title={t('nav.week')} />
          <div className="pt-16">
            <EmptyState
              icon="calendarViewWeek"
              shape="softBurst"
              title={t('timetable.comingTitle')}
            >
              {t('timetable.comingBody')}
            </EmptyState>
          </div>
        </TwoPanes>
      ) : (
        <div className={compact ? '' : 'mx-auto max-w-180 px-6'}>{today}</div>
      )}
    </>
  )
}
