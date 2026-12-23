import { onlineManager } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { ApiError, type Me, type UnlinkUptProblem } from '../api/client'
import { useMe, useUnlinkUpt } from '../api/useAccount'
import { useCampusVirtual } from '../api/useCampusVirtual'
import { useApiStatus } from '../api/useApiStatus'
import {
  isReminderLead,
  reminderLeads,
  useReminders,
  useSetReminders,
  type ReminderLead,
} from '../api/useReminders'
import { useAuth } from '../auth'
import { AddEmail } from '../auth/AddEmail'
import { ChangeEmail } from '../auth/ChangeEmail'
import { useWaitMessage } from '../auth/codeFlow'
import { OtherDevices } from '../auth/OtherDevices'
import { PersonalEmailPrompt } from '../auth/PersonalEmailPrompt'
import { ProblemMessage } from '../auth/ProblemMessage'
import { updateUser } from '../auth/session'
import { SignOutButton } from '../auth/SignOutButton'
import { UnlinkUpt } from '../auth/UnlinkUpt'
import { CampusVirtualSection } from '../campusVirtual/CampusVirtualSection'
import { StorageSection } from '../files/StorageSection'
import { NotificationSettings } from '../notifications/NotificationSettings'
import { Avatar } from '../components/Avatar'
import { Banner } from '../components/Banner'
import { Breakable } from '../components/Breakable'
import { Button } from '../components/Button'
import { DeleteAccountDialog } from '../components/DeleteAccount'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { List, ListItem, SectionTitle } from '../components/List'
import { rememberLeaving, rememberOrigin } from '../components/origin'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Segmented } from '../components/Segmented'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { SwitchRow } from '../components/Switch'
import { TopAppBar } from '../components/TopAppBar'
import { useWindowClass } from '../design/media'
import { useMySubjects, useSettings } from '../timetable/api'
import { useTimetableText } from '../timetable/hooks'
import { groupLabel, stepPath, type Ahead } from '../timetable/semesters'
import { useDateTimeFormat } from '../i18n/format'

/**
 * Profile, as Android's settings (prototype D): the account, how the student signs in (email,
 * UPT), class reminders, Campus Virtual, the language, about, sign out at the foot and deleting the
 * account in its own danger section. On the phone it is a screen of its own (it grows out of the avatar, with a
 * way back); on wider windows a centred column.
 */
export function ProfilePage() {
  const { compact } = useWindowClass()
  // On the phone it grows out of the avatar, and goes back into it (`PageFlight`).
  useLayoutEffect(() => {
    if (compact) return () => rememberLeaving('profile')
  }, [compact])
  return <Profile compact={compact} />
}

function Profile({ compact }: { compact: boolean }) {
  const { t } = useTranslation()
  const { user, linkUpt } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // Re-read on every visit: UPT may have been linked or unlinked on another device.
  const me = useMe()
  const [deleting, setDeleting] = useState(false)
  if (!user) return null

  // Back to where the student came from, or Today when Profile was opened directly.
  const back = () => (location.key === 'default' ? navigate('/today') : navigate(-1))

  return (
    <div className={compact ? '' : 'px-6'}>
      <title>{t('pageTitle', { page: t('nav.profile') })}</title>
      <div className="mx-auto max-w-170">
        <TopAppBar
          large={compact}
          title={t('profile.title')}
          leading={
            compact ? (
              <IconButton
                icon="arrowBack"
                label={t('common.back')}
                className="ml-1"
                onClick={back}
              />
            ) : undefined
          }
        />
        <div className="px-4 pb-10">
          <List>
            <ListItem
              leading={<Avatar user={user} size={48} />}
              headline={
                <span className="text-title-m">
                  <Breakable>{user.displayName}</Breakable>
                </span>
              }
              supporting={user.email ? <Breakable>{user.email}</Breakable> : t('profile.noEmail')}
            />
          </List>
          <SavedDataNotice query={me} className="mt-3" />

          <SignInMethods user={user} startLinkingUpt={() => void linkUpt()} />
          <TimetableSettings />
          <Reminders />
          {user.uptLinked && <NotificationSettings />}
          <CampusVirtualSection user={user} />
          <StorageSection />

          <SectionTitle id="profile-language">{t('profile.language')}</SectionTitle>
          <List>
            <li className="cp-item py-4">
              <LanguageSwitch className="w-full" />
            </li>
          </List>

          {!compact && <Shortcuts />}
          <About />

          <SignOutButton variant="tonal" size="lg" className="mt-8 w-full" />

          <section aria-labelledby="profile-delete" className="mt-6">
            <SectionTitle id="profile-delete" danger>
              {t('deleteAccount.title')}
            </SectionTitle>
            <List>
              <ListItem
                icon="delete"
                danger
                headline={t('deleteAccount.row')}
                supporting={t('deleteAccount.body')}
                onClick={() => setDeleting(true)}
              />
            </List>
          </section>
        </div>
      </div>
      <DeleteAccountDialog user={user} open={deleting} onClose={() => setDeleting(false)} />
    </div>
  )
}

/** How the student signs in: the email (add or change it) and UPT (link or unlink it). */
function SignInMethods({ user, startLinkingUpt }: { user: Me; startLinkingUpt: () => void }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const { uptBusy, uptWaiting, uptOutcome, clearUptOutcome } = useAuth()
  const unlink = useUnlinkUpt()
  const campusVirtual = useCampusVirtual(user.uptLinked)
  const [confirming, setConfirming] = useState(false)
  const [changing, setChanging] = useState(false)
  const [emailSaved, setEmailSaved] = useState<'added' | 'changed' | null>(null)
  // The "Add an email" button goes away with the dialog it opened: focus the confirmation instead
  // (and after a change, so the new address is read out).
  const savedRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (emailSaved) savedRef.current?.focus()
  }, [emailSaved])
  const waitMessage = useWaitMessage()
  const upt = user.identities.find((item) => item.provider === 'upt-microsoft')
  const linkOutcome = uptOutcome?.intent === 'link' ? uptOutcome : null
  // Without an email, UPT is the only way back in: the API refuses to unlink it.
  const canUnlink = user.email !== null

  const refused = unlink.error instanceof ApiError ? unlink.error : null
  const from = (refused?.body as Partial<UnlinkUptProblem> | null)?.availableAt
  const unlinkRefusal =
    refused?.type === 'last-sign-in-method'
      ? t('account.upt.lastMethod')
      : refused?.type === 'unlink-too-soon'
        ? from
          ? t('account.upt.tooSoonUntil', { date: format.dateTime(Date.parse(from)) })
          : t('account.upt.tooSoon')
        : unlink.isError && !confirming
          ? (waitMessage(unlink.error) ?? t('account.upt.unlinkFailed'))
          : null

  const linkUpt = () => {
    unlink.reset()
    startLinkingUpt()
  }

  return (
    <section aria-labelledby="profile-methods">
      <SectionTitle id="profile-methods">{t('account.methodsTitle')}</SectionTitle>

      <div className="mb-3 flex flex-col gap-3 empty:hidden">
        <PersonalEmailPrompt
          user={user}
          closedClassName="-mt-3"
          headingLevel="h3"
          onLinkUpt={linkUpt}
        />
        {linkOutcome && (
          <Banner
            tone={linkOutcome.problem ? 'error' : 'success'}
            role={linkOutcome.problem ? 'alert' : 'status'}
            dismissLabel={t('common.dismiss')}
            onDismiss={clearUptOutcome}
          >
            {linkOutcome.problem ? (
              <ProblemMessage problem={linkOutcome.problem} />
            ) : (
              t('account.upt.linked')
            )}
          </Banner>
        )}
        {unlinkRefusal && (
          <Banner tone="error" role="alert">
            {unlinkRefusal}
          </Banner>
        )}
        {emailSaved && user.email && (
          <div ref={savedRef} tabIndex={-1} className="outline-none">
            <Banner
              tone="success"
              role="status"
              dismissLabel={t('common.dismiss')}
              onDismiss={() => setEmailSaved(null)}
            >
              {emailSaved === 'added'
                ? t('account.email.added', { email: user.email })
                : t('account.email.changed', { email: user.email })}
            </Banner>
          </div>
        )}
        {unlink.isSuccess && !upt && (
          <Banner tone="success" role="status">
            {t('account.upt.unlinked')}
          </Banner>
        )}
      </div>

      <List>
        <ListItem
          icon="mail"
          wrapTrailing
          headline={t('account.email.label')}
          supporting={
            user.email ? (
              <Breakable>{user.email}</Breakable>
            ) : (
              <>
                <span className="block">{t('account.email.none')}</span>
                <span className="block">{t('account.email.why')}</span>
              </>
            )
          }
          trailing={
            user.email ? (
              <Button
                variant="text"
                size="sm"
                onClick={() => {
                  setEmailSaved(null)
                  setChanging(true)
                }}
              >
                {t('account.email.change')}
              </Button>
            ) : (
              <AddEmail
                onAdded={(updated) => {
                  updateUser(updated)
                  setEmailSaved('added')
                }}
              />
            )
          }
        />
        <ListItem
          icon="school"
          wrapTrailing
          headline={t('account.upt.label')}
          supporting={
            upt ? (
              <>
                <span className="block">
                  <Breakable>{upt.email ?? t('account.upt.linkedNoEmail')}</Breakable>
                </span>
                <span className="block text-body-s">
                  {t('account.upt.linkedOn', { date: format.date(Date.parse(upt.linkedAt)) })}
                </span>
              </>
            ) : (
              <>
                <span className="block">{t('account.upt.notLinked')}</span>
                <span className="block" aria-live="polite">
                  {uptWaiting === 'link' ? t('account.upt.waiting') : t('account.upt.why')}
                </span>
              </>
            )
          }
          trailing={
            upt ? (
              <Button
                variant="text"
                size="sm"
                disabled={!canUnlink}
                onClick={() => {
                  unlink.reset()
                  setConfirming(true)
                }}
              >
                {t('account.upt.unlink')}
              </Button>
            ) : (
              <Button size="sm" icon="link" loading={uptBusy} onClick={linkUpt}>
                {t('account.upt.link')}
              </Button>
            )
          }
        />
        <OtherDevices />
      </List>
      {upt && !canUnlink && (
        <p className="m-0 px-1 pt-2 text-body-s text-on-surface-variant">
          {t('account.upt.lastMethod')}
        </p>
      )}

      <ChangeEmail
        user={user}
        open={changing}
        onClose={() => setChanging(false)}
        onChanged={(updated) => {
          updateUser(updated)
          setEmailSaved('changed')
        }}
        onLinkUpt={linkUpt}
      />

      <UnlinkUpt
        open={confirming}
        body={
          // Campus Virtual was connected as this UPT account: it goes with it.
          campusVirtual.data && campusVirtual.data.status !== 'notConnected'
            ? t('account.upt.unlinkBodyCampusVirtual', { email: user.email ?? '' })
            : t('account.upt.unlinkBody', { email: user.email ?? '' })
        }
        unlink={unlink}
        onStart={clearUptOutcome}
        onClose={() => setConfirming(false)}
      />
    </section>
  )
}

/** The study group (leading to timetable setup) and the optional subjects (their own page). */
function TimetableSettings() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const settings = useSettings()
  const subjects = useMySubjects()
  const text = useTimetableText()
  // The coming semester's are chosen beside this one's.
  const mine = subjects.data?.filter((s) => !s.fromAnotherSemester)
  const gone = mine?.filter((s) => s.noLongerOffered).length ?? 0
  const group = settings.data?.studyGroup
  const ahead = settings.data?.nextSemester
  const warning = settings.data?.fromAnotherSemester
    ? t('setup.prompt.fromAnotherSemester')
    : settings.data?.noLongerOffered
      ? t('setup.prompt.noLongerOffered')
      : null
  return (
    <section aria-labelledby="profile-timetable">
      <SectionTitle id="profile-timetable">{t('profile.timetable.title')}</SectionTitle>
      {waitingOffline(settings) ? (
        <NothingSaved />
      ) : settings.isPending ? (
        <div role="status" aria-label={t('profile.timetable.loading')}>
          <Skeleton className="h-18 rounded-lg-inc" />
        </div>
      ) : settings.isError && !settings.data ? (
        // Not "No group yet": it may well have one.
        <LoadError onRetry={() => void settings.refetch()} retrying={settings.isFetching}>
          {t('profile.timetable.loadFailed')}
        </LoadError>
      ) : (
        <List>
          <ListItem
            icon="groups"
            wrapTrailing
            headline={
              group
                ? t('profile.timetable.group', {
                    programme: group.programmeCode,
                    year: group.year,
                    group: groupLabel(group),
                  })
                : t('profile.timetable.noGroup')
            }
            supporting={
              warning ? (
                <span className="text-error">{warning}</span>
              ) : (
                (group?.programmeName ?? t('profile.timetable.noGroupWhy'))
              )
            }
            trailing={
              <Button
                variant={group ? 'text' : 'filled'}
                size="sm"
                aria-label={
                  group ? t('profile.timetable.changeGroup') : t('profile.timetable.chooseGroup')
                }
                onClick={() => navigate('/setup')}
              >
                {group ? t('profile.timetable.change') : t('profile.timetable.choose')}
              </Button>
            }
          />
          {group && (
            <ListItem
              icon="school"
              to="/profile/subjects"
              originKey="subjects"
              onClick={(event) =>
                rememberOrigin(event.currentTarget, t('profile.timetable.subjects'))
              }
              headline={t('profile.timetable.subjects')}
              supporting={
                settings.data?.chooseSubjects ? (
                  <span className="text-error">{t('profile.timetable.subjectsMissing')}</span>
                ) : (
                  mine &&
                  // Not the ones everyone takes and only picks a time for.
                  [
                    t('profile.timetable.subjectsChosen', {
                      count: mine.filter((s) => s.choice === 'optional' && !s.noLongerOffered)
                        .length,
                    }),
                    gone > 0 && t('profile.timetable.subjectsGone', { count: gone }),
                  ]
                    .filter(Boolean)
                    .join(', ')
                )
              }
              trailing={<Icon name="chevronRight" className="text-on-surface-variant" />}
            />
          )}
        </List>
      )}
      {group && ahead && (
        <>
          <p className="m-0 px-1 pt-5 pb-2 text-label-l text-on-surface-variant">
            {t('profile.timetable.aheadTitle', {
              number: ahead.number,
              date: text.dayMonth(ahead.startsOn),
            })}
          </p>
          <SemesterAhead ahead={ahead} />
        </>
      )}
    </section>
  )
}

/** The same two rows for the coming semester, once its timetable is there. */
function SemesterAhead({ ahead }: { ahead: Ahead }) {
  const { t } = useTranslation()
  const { studyGroup: group, pickGroupAgain, chooseSubjects } = ahead
  const chevron = <Icon name="chevronRight" className="text-on-surface-variant" />
  return (
    <List>
      <ListItem
        icon="groups"
        to={stepPath('group', ahead)}
        headline={
          group && !pickGroupAgain
            ? t('profile.timetable.group', {
                programme: group.programmeCode,
                year: group.year,
                group: groupLabel(group),
              })
            : t('setup.prompt.pickAhead')
        }
        supporting={
          pickGroupAgain ? (
            <span className="text-error">{t('profile.timetable.groupMissing')}</span>
          ) : (
            group?.programmeName
          )
        }
        trailing={chevron}
      />
      {group && !pickGroupAgain && (
        <ListItem
          icon="school"
          to={stepPath('subjects', ahead)}
          headline={t('profile.timetable.subjects')}
          supporting={
            chooseSubjects && (
              <span className="text-error">{t('profile.timetable.subjectsMissing')}</span>
            )
          }
          trailing={chevron}
        />
      )}
    </List>
  )
}

/**
 * Class reminders (`/me/reminders`): on or off, and how long before each class. The API sends
 * them as push notifications to the phones where the app is signed in; the web only sets them.
 */
function Reminders() {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  const reminders = useReminders()
  const save = useSetReminders((error) =>
    snack(waitMessage(error) ?? t('profile.reminders.saveFailed')),
  )
  const minutes = reminders.data?.minutesBefore ?? null
  // The lead to come back to when they're turned on again (10 minutes until one is chosen).
  const [lead, setLead] = useState<ReminderLead>(10)
  if (isReminderLead(minutes) && minutes !== lead) setLead(minutes)
  const on = minutes !== null

  return (
    <section aria-labelledby="profile-reminders">
      <SectionTitle id="profile-reminders">{t('profile.reminders.title')}</SectionTitle>
      {reminders.isPending ? (
        reminders.fetchStatus === 'paused' ? (
          <NothingSaved />
        ) : (
          <div role="status" aria-label={t('profile.reminders.loading')}>
            <Skeleton className="h-18 rounded-lg-inc" />
          </div>
        )
      ) : reminders.isError && !reminders.data ? (
        <Banner
          tone="error"
          role="alert"
          action={
            <Button
              variant="text"
              size="sm"
              icon="refresh"
              loading={reminders.isFetching}
              onClick={() => void reminders.refetch()}
            >
              {t('profile.reminders.retry')}
            </Button>
          }
        >
          {t('profile.reminders.loadFailed')}
        </Banner>
      ) : (
        <List>
          <li>
            <SwitchRow
              checked={on}
              onChange={(value) => save.mutate(value ? lead : null)}
              icon={on ? 'notificationsActive' : 'notificationsOff'}
              label={t('profile.reminders.classReminders')}
              supporting={
                on
                  ? t('profile.reminders.onBody', { count: minutes ?? lead })
                  : t('profile.reminders.offBody')
              }
            />
          </li>
          {on && (
            <li className="cp-item flex-col items-stretch gap-3 py-4">
              <span className="text-body-l">{t('profile.reminders.howLong')}</span>
              <Segmented
                label={t('profile.reminders.howLong')}
                small
                value={String(minutes ?? lead)}
                onChange={(value) => {
                  const next = Number(value)
                  if (isReminderLead(next)) save.mutate(next)
                }}
                options={reminderLeads.map((value) => ({
                  value: String(value),
                  label:
                    value === 60
                      ? t('profile.reminders.hour')
                      : t('profile.reminders.minutes', { count: value }),
                }))}
              />
            </li>
          )}
        </List>
      )}
      <p className="m-0 px-1 pt-3 text-body-s text-on-surface-variant">
        {t('profile.reminders.phonesOnly')}
      </p>
    </section>
  )
}

/** Where the data comes from, the server's state, the privacy policy. */
/** The keys that aren't written anywhere else (or only as symbols). */
const SHORTCUTS = [
  { keys: ['F6'], what: 'panes' },
  { keys: ['Esc'], what: 'close' },
  { keys: ['←', '→'], what: 'step', names: ['left', 'right'] },
  { keys: ['T'], what: 'now' },
  { keys: ['/'], what: 'search' },
] as const

function Shortcuts() {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="profile-keys">
      <SectionTitle id="profile-keys">{t('profile.keys.title')}</SectionTitle>
      <ul className="cp-list">
        {SHORTCUTS.map((shortcut) => (
          <li key={shortcut.what} className="cp-item">
            <span className="flex w-20 flex-none gap-1.5">
              {shortcut.keys.map((key, index) => (
                <kbd
                  key={key}
                  className="rounded-xs bg-surface-container-highest px-2 py-0.5 font-sans text-label-l"
                >
                  {'names' in shortcut ? (
                    <>
                      <span aria-hidden="true">{key}</span>
                      <span className="sr-only">{t(`profile.keys.${shortcut.names[index]}`)}</span>
                    </>
                  ) : (
                    key
                  )}
                </kbd>
              ))}
            </span>
            <span className="cp-item-body text-body-m">{t(`profile.keys.${shortcut.what}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function About() {
  const { t } = useTranslation()
  const status = useApiStatus()
  const checking = status.isPending || (status.isError && status.isFetching)
  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  )
  const statusText = !online
    ? t('profile.server.offline')
    : checking
      ? t('profile.server.checking')
      : status.isError
        ? t('profile.server.unreachable')
        : status.data === 'online'
          ? t('profile.server.online')
          : t('profile.server.degraded')

  return (
    <section aria-labelledby="profile-about">
      <SectionTitle id="profile-about">{t('profile.about')}</SectionTitle>
      <List>
        <ListItem icon="info" headline={t('profile.source')} supporting={t('profile.sourceBody')} />
        <ListItem
          icon={status.isError && !checking ? 'cloudOff' : 'cloudDone'}
          headline={t('profile.server.label')}
          supporting={<span role="status">{statusText}</span>}
          trailing={
            status.isError && !checking ? (
              <Button variant="text" size="sm" icon="refresh" onClick={() => void status.refetch()}>
                {t('profile.server.retry')}
              </Button>
            ) : undefined
          }
        />
        <ListItem
          icon="lock"
          headline={t('layout.privacy')}
          to="/privacy"
          trailing={<Icon name="chevronRight" className="text-on-surface-variant" />}
        />
      </List>
    </section>
  )
}
