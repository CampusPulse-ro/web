import { useLayoutEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { List, ListItem, SectionTitle } from '../components/List'
import { Modal, ModalActions } from '../components/Modal'
import { rememberLeaving } from '../components/origin'
import { Segmented } from '../components/Segmented'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { Steps } from '../components/Steps'
import { SwitchRow } from '../components/Switch'
import { TopAppBar } from '../components/TopAppBar'
import { capital } from '../i18n/format'
import { useWaitMessage } from '../auth/codeFlow'
import { useAuth } from '../auth/context'
import { SignOutButton } from '../auth/SignOutButton'
import { waitingOffline } from '../api/queryState'
import { radioFocusKeyDown, radioKeyDown, radioTabIndex } from '../components/radioKeys'
import { haptic } from '../design/haptics'
import { useWindowClass } from '../design/media'
import {
  useGroupChoices,
  useMySubjects,
  useProgrammes,
  useSaveSetup,
  useSemester,
  useSettings,
  type ChoiceSubject,
  type DayOfWeek,
  type OfferedSlot,
  type Programme,
  type StudentSettings,
  type StudyGroup,
} from '../timetable/api'
import { addDays, mondayOf } from '../timetable/dates'
import { useCampusNow, useTimetableText } from '../timetable/hooks'
import { aheadOf, groupLabel, type Ahead } from '../timetable/semesters'

type User = NonNullable<ReturnType<typeof useAuth>['user']>
/** An account made with UPT alone has no email of its own: its UPT address then, or the name. */
const addressOf = ({ email, identities, displayName }: User) =>
  email ?? identities.find((identity) => identity.email)?.email ?? displayName

type Step = 'programme' | 'group' | 'subjects'
const ORDER: Step[] = ['programme', 'group', 'subjects']

/** Whether a subject is taken, and at which offered time (null: none picked yet). */
type Pick = { on: boolean; slot: string | null }

const FROM_MONDAY: Record<DayOfWeek, number> = {
  monday: 0,
  tuesday: 1,
  wednesday: 2,
  thursday: 3,
  friday: 4,
  saturday: 5,
  sunday: 6,
}

/**
 * Timetable setup (#32): the programme, then the year and the group, then the subjects the group
 * chooses: optional ones turned on or off, and a lab time where there is a choice. Saved at the
 * end (group first, then the subjects). Opened from Today's prompt or from Profile's group; it
 * goes back there when done. Changing only the subjects is Profile's own page (`SubjectsPage`).
 * `?semester=`: the same for the coming semester, which leaves this one as it is.
 */
export function SetupPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const settings = useSettings()
  const ahead = aheadOf(settings.data, params.get('semester'))
  const programmes = useProgrammes(ahead?.semesterId)
  const current = (ahead ? ahead.studyGroup : settings.data?.studyGroup) ?? null
  const suggested = (ahead ?? settings.data)?.suggestedGroup ?? null
  const [programmeCode, setProgrammeCode] = useState<string | null>(null)
  const [groupId, setGroupId] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('programme')
  const [direction, setDirection] = useState<1 | -1>(1)

  const programme = programmes.data?.find(
    (p) => p.code === (programmeCode ?? current?.programmeCode),
  )
  const chosenGroup = groupId ?? (step === 'subjects' ? (current?.id ?? null) : null)

  const go = (next: Step) => {
    setDirection(ORDER.indexOf(next) > ORDER.indexOf(step) ? 1 : -1)
    setStep(next)
    window.scrollTo(0, 0)
  }
  const leave = () => (location.key === 'default' ? navigate('/today') : navigate(-1))
  const back = () => (step === 'programme' ? leave() : go(ORDER[ORDER.indexOf(step) - 1]))

  let body
  if (waitingOffline(settings) || waitingOffline(programmes)) {
    body = <NothingSaved />
  } else if (settings.isPending || programmes.isPending) {
    body = <ListSkeleton />
  } else if ((programmes.isError && !programmes.data) || (settings.isError && !settings.data)) {
    body = (
      <LoadError
        retrying={programmes.isFetching || settings.isFetching}
        onRetry={() => {
          void programmes.refetch()
          void settings.refetch()
        }}
      >
        {t('setup.loadFailed')}
      </LoadError>
    )
  } else if (!programmes.data || programmes.data.length === 0) {
    body = (
      <EmptyState icon="eventAvailable" title={t('timetable.noSemesterTitle')}>
        {t('timetable.noSemesterBody')}
      </EmptyState>
    )
  } else if (step === 'programme') {
    body = (
      <ProgrammeStep
        programmes={programmes.data}
        current={current}
        settings={settings.data}
        ahead={ahead}
        suggested={suggested}
        onSuggested={(group) => {
          setProgrammeCode(group.programmeCode)
          setGroupId(group.id)
          go('subjects')
        }}
        onPick={(code) => {
          setProgrammeCode(code)
          setGroupId(null)
          go('group')
        }}
      />
    )
  } else if (step === 'group' && programme) {
    body = (
      <GroupStep
        programme={programme}
        current={current}
        groupId={groupId}
        onPick={setGroupId}
        onNext={(id) => {
          setGroupId(id)
          go('subjects')
        }}
      />
    )
  } else if (chosenGroup) {
    body = <SubjectsStep groupId={chosenGroup} ahead={ahead} onSaved={leave} />
  } else {
    body = (
      <ProgrammeStep
        programmes={programmes.data}
        current={current}
        settings={settings.data}
        ahead={ahead}
        suggested={null}
        onSuggested={() => undefined}
        onPick={(code) => {
          setProgrammeCode(code)
          go('group')
        }}
      />
    )
  }

  // An old link to the subjects alone: Profile's page for them now (#189).
  if (params.get('step') === 'subjects') return <Navigate to="/profile/subjects" replace />

  const stepNumber = ORDER.indexOf(step) + 1
  return (
    <div className={compact ? '' : 'px-6'}>
      <title>{t('pageTitle', { page: t('setup.title') })}</title>
      <div className="mx-auto max-w-170">
        <TopAppBar
          large={compact}
          title={t(`setup.${step}.heading`)}
          subtitle={[
            ahead && t('setup.semester', { number: ahead.number }),
            t('setup.stepOf', { step: stepNumber, steps: ORDER.length }),
          ]
            .filter(Boolean)
            .join(' · ')}
          leading={
            <IconButton
              icon="arrowBack"
              label={step === 'programme' ? t('common.back') : t('setup.previousStep')}
              className="ml-1"
              onClick={back}
            />
          }
        />
        <div className="px-4 pb-12">
          <Steps step={step} direction={direction}>
            {body}
          </Steps>
          {/* A new account may be the wrong one: a way out before anything is set up in it. */}
          {step === 'programme' && settings.data && !current && user && (
            <p className="mt-8 mb-0 px-1 text-body-m text-on-surface-variant">
              {t('setup.signedInAs', { email: addressOf(user) })}{' '}
              <SignOutButton link={t('setup.notYou')} />
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * The optional subjects and lab times alone, from Profile (#189): not the setup flow (no steps,
 * no Skip). Back and Save go straight back to Profile. Without a group yet, setup it is.
 * `?semester=`: the coming semester's.
 */
export function SubjectsPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const navigate = useNavigate()
  const location = useLocation()
  const settings = useSettings()
  const [params] = useSearchParams()
  const ahead = aheadOf(settings.data, params.get('semester'))
  const group = (ahead ? ahead.studyGroup : settings.data?.studyGroup) ?? null
  const back = () => (location.key === 'default' ? navigate('/profile') : navigate(-1))
  // Back runs the page into Profile's row again.
  useLayoutEffect(() => () => rememberLeaving('subjects'), [])

  let body
  if (waitingOffline(settings)) body = <NothingSaved />
  else if (settings.isPending) body = <ListSkeleton />
  else if (settings.isError && !settings.data)
    body = (
      <LoadError retrying={settings.isFetching} onRetry={() => void settings.refetch()}>
        {t('setup.loadFailed')}
      </LoadError>
    )
  else if (!group)
    return <Navigate to={ahead ? `/setup?semester=${ahead.semesterId}` : '/setup'} replace />
  else body = <SubjectsStep groupId={group.id} ahead={ahead} onSaved={back} edit />

  return (
    <div className={compact ? '' : 'px-6'}>
      <title>{t('pageTitle', { page: t('profile.timetable.subjects') })}</title>
      <div className="mx-auto max-w-170">
        <TopAppBar
          large={compact}
          title={t('profile.timetable.subjects')}
          subtitle={ahead ? t('setup.semester', { number: ahead.number }) : undefined}
          leading={
            <IconButton
              icon="arrowBack"
              label={t('setup.backToProfile')}
              className="ml-1"
              onClick={back}
            />
          }
        />
        <div className="px-4 pb-12">{body}</div>
      </div>
    </div>
  )
}

/** Step 1: the programme. Choosing one goes on to its years and groups. The group that the API suggests
 * for a semester whose timetable doesn't have the student's comes first, for them to say yes to. */
function ProgrammeStep({
  programmes,
  current,
  settings,
  ahead,
  suggested,
  onSuggested,
  onPick,
}: {
  programmes: Programme[]
  current: StudyGroup | null
  settings: StudentSettings | undefined
  ahead: Ahead | null
  suggested: StudyGroup | null
  onSuggested: (group: StudyGroup) => void
  onPick: (code: string) => void
}) {
  const { t } = useTranslation()
  const semester = useSemester()
  const number = ahead?.number ?? semester.data?.number
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 px-1 text-body-l text-on-surface-variant">
        {ahead ? t('setup.ahead.about') : t('setup.programme.about')}
      </p>
      {!ahead && settings?.fromAnotherSemester && (
        <Banner tone="info" role="status">
          {t('setup.prompt.fromAnotherSemester')}
        </Banner>
      )}
      {!ahead && settings?.noLongerOffered && !settings.fromAnotherSemester && (
        <Banner tone="info" role="status">
          {t('setup.prompt.noLongerOffered')}
        </Banner>
      )}
      {suggested && number !== undefined && (
        <section
          aria-labelledby="setup-suggested"
          className="flex flex-col items-start gap-3 rounded-xl-inc bg-surface-container p-6"
        >
          <h2 id="setup-suggested" className="m-0 text-title-m">
            {t('setup.suggested.title', { number })}
          </h2>
          <p className="m-0 text-body-l">
            {t('profile.timetable.group', {
              programme: suggested.programmeCode,
              year: suggested.year,
              group: groupLabel(suggested),
            })}
            <span className="block text-body-m text-on-surface-variant">
              {suggested.programmeName}
            </span>
          </p>
          <Button icon="check" onClick={() => onSuggested(suggested)}>
            {t('setup.suggested.yes')}
          </Button>
        </section>
      )}
      {suggested && <SectionTitle>{t('setup.suggested.other')}</SectionTitle>}
      <List label={t('setup.programme.heading')}>
        {programmes.map((p) => (
          <ListItem
            key={p.code}
            headline={p.name}
            supporting={p.code}
            onClick={() => onPick(p.code)}
            trailing={
              <span className="flex items-center gap-2 text-on-surface-variant">
                {p.code === current?.programmeCode && (
                  <span className="cp-chip cp-chip--small bg-secondary-container text-on-secondary-container">
                    {t('setup.current')}
                  </span>
                )}
                <Icon name="chevronRight" />
              </span>
            }
          />
        ))}
      </List>
    </div>
  )
}

/** Step 2: the year, then the study group within it. */
function GroupStep({
  programme,
  current,
  groupId,
  onPick,
  onNext,
}: {
  programme: Programme
  current: StudyGroup | null
  groupId: string | null
  onPick: (id: string) => void
  onNext: (id: string) => void
}) {
  const { t } = useTranslation()
  const years = programme.years
  const currentHere = current && current.programmeCode === programme.code ? current : null
  const [chosenYear, setChosenYear] = useState<number | null>(null)
  // Start from the student's group when it's in this programme, or from the only year.
  const year =
    chosenYear ?? currentHere?.year ?? (years.length === 1 ? (years[0]?.year ?? null) : null)
  const groups = years.find((y) => y.year === year)?.groups ?? []
  const picked =
    groupId ??
    (currentHere && groups.some((g) => g.id === currentHere.id) ? currentHere.id : null) ??
    (groups.length === 1 ? (groups[0]?.id ?? null) : null)

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 px-1 text-body-l text-on-surface-variant">{programme.name}</p>
      <SectionTitle>{t('setup.group.year')}</SectionTitle>
      <Segmented
        label={t('setup.group.year')}
        value={year === null ? '' : String(year)}
        onChange={(value) => {
          setChosenYear(Number(value))
        }}
        options={years.map((y) => ({
          value: String(y.year),
          label: t('setup.group.yearN', { year: y.year }),
        }))}
      />
      {year !== null ? (
        <>
          <SectionTitle>{t('setup.group.group')}</SectionTitle>
          <p className="m-0 px-1 pb-2 text-body-m text-on-surface-variant">
            {t('setup.group.groupAbout')}
          </p>
          <div
            role="radiogroup"
            aria-label={t('setup.group.group')}
            className="flex flex-wrap gap-2"
            onKeyDown={radioKeyDown}
          >
            {groups.map((g, index) => {
              const on = g.id === picked
              return (
                <button
                  key={g.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={radioTabIndex(
                    on,
                    index,
                    groups.some((x) => x.id === picked),
                  )}
                  className="cp-chip cp-chip--filter cp-state font-narrow tabular-nums"
                  onClick={() => {
                    haptic('selection')
                    onPick(g.id)
                  }}
                >
                  {on && <Icon name="check" size={18} />}
                  {g.series ? `${g.series} ${g.label}` : g.label}
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <p className="m-0 px-1 pt-2 text-body-m text-on-surface-variant">
          {t('setup.group.pickYear')}
        </p>
      )}
      <div className="mt-8 flex flex-col items-stretch gap-2 sm:items-end">
        <Button
          size="lg"
          icon="arrowForward"
          disabled={!picked}
          onClick={() => picked && onNext(picked)}
        >
          {t('setup.continue')}
        </Button>
      </div>
    </div>
  )
}

/**
 * Step 3: the subjects this group chooses. An optional one is turned on or off; one everyone
 * takes at a time they pick (`pickSlot`) needs one of its offered times. "Skip" saves only the
 * group (and keeps the choices the group still has).
 */
function SubjectsStep({
  groupId,
  ahead,
  onSaved,
  edit = false,
}: {
  groupId: string
  /** The coming semester, when these are its subjects; null: this one's. */
  ahead: Ahead | null
  onSaved: () => void
  /** Profile's page for the subjects alone: no Skip, Save (#189). */
  edit?: boolean
}) {
  const { t } = useTranslation()
  const text = useTimetableText()
  const snack = useSnackbar()
  const waitMessage = useWaitMessage()
  const choices = useGroupChoices(groupId)
  const groupBefore = ahead?.studyGroup?.id
  const before = useGroupChoices(groupBefore === groupId ? null : groupBefore)
  const mine = useMySubjects()
  const semester = useSemester()
  const settings = useSettings()
  const now = useCampusNow()
  const save = useSaveSetup()
  const [changed, setChanged] = useState<Record<string, Pick>>({})
  const [picking, setPicking] = useState<ChoiceSubject | null>(null)
  const [missing, setMissing] = useState<string[]>([])

  const subjects = (choices.data ?? []).filter((s) => s.choice !== 'fixed')
  const fixed = (choices.data ?? []).filter((s) => s.choice === 'fixed')
  const mustPick = subjects.filter((s) => s.choice === 'pickSlot')
  const optional = subjects.filter((s) => s.choice === 'optional')
  const allWeeks = semester.data?.weeks.length ?? 0
  // What the student chose lists every semester's subjects: only this step's are its business. The
  // coming semester's are those that its group offers, or the one picked for it before does.
  const theirs = new Set([...(choices.data ?? []), ...(before.data ?? [])].map((s) => s.id))
  const chosenHere = (mine.data ?? []).filter((m) =>
    ahead ? theirs.has(m.subjectId) : !m.fromAnotherSemester,
  )
  const gone = chosenHere.filter((m) => m.noLongerOffered)

  /** What's on screen for a subject: the change made here, else what's saved, else a default. */
  const pickOf = (subject: ChoiceSubject): Pick => {
    const local = changed[subject.id]
    if (local) return local
    const saved = mine.data?.find((s) => s.subjectId === subject.id)
    const savedSlot = subject.offers.some((o) => o.id === saved?.offeredSlotId)
      ? (saved?.offeredSlotId ?? null)
      : null
    const only = subject.offers.length === 1 ? (subject.offers[0]?.id ?? null) : null
    return { on: subject.choice === 'pickSlot' || Boolean(saved), slot: savedSlot ?? only }
  }
  const setPick = (subject: ChoiceSubject, pick: Pick) => {
    setChanged((before) => ({ ...before, [subject.id]: pick }))
    setMissing((before) => before.filter((id) => id !== subject.id))
  }

  // Any week shows the weekday's name; this one is as good as another.
  const monday = mondayOf(now.date)
  const describe = (offer: OfferedSlot) => {
    const day = text.weekday(addDays(monday, FROM_MONDAY[offer.weekday]))
    const when = `${capital(day)} ${offer.startsAt.slice(0, 5)}–${offer.endsAt.slice(0, 5)}`
    const weeks =
      offer.weeks.length > 0 && offer.weeks.length < allWeeks
        ? t('setup.subjects.weeks', { weeks: offer.weeks.join(', ') })
        : null
    return {
      when,
      details: [text.kinds(offer.kinds), offer.room, weeks].filter(Boolean).join(' · '),
    }
  }

  /** `none`: the student takes none of the optional ones, which is an answer too. */
  const finish = (withSubjects: boolean, none = false) => {
    const picks = withSubjects
      ? subjects
          .filter((s) => {
            const pick = pickOf(s)
            return s.choice === 'optional' ? pick.on && !none : pick.slot !== null
          })
          .map((s) => ({ subjectId: s.id, offeredSlotId: pickOf(s).slot }))
      : []
    // A subject everyone takes at a time they pick can't be left without a time.
    const noTime = withSubjects
      ? subjects.filter((s) => {
          const pick = pickOf(s)
          const taken = s.choice === 'optional' ? pick.on && !none : pick.on
          return taken && s.offers.length > 1 && pick.slot === null
        })
      : []
    if (noTime.length > 0) {
      setMissing(noTime.map((s) => s.id))
      document.getElementById(`subject-${noTime[0].id}`)?.focus()
      return
    }
    // Drop every saved choice that no longer applies: turned off here, or one the group doesn't
    // offer (after a change of group). Skip keeps the choices the group still has.
    const pickedIds = new Set(picks.map((p) => p.subjectId))
    const offeredIds = new Set(subjects.map((s) => s.id))
    const drops = chosenHere
      .filter((m) => (withSubjects ? !pickedIds.has(m.subjectId) : !offeredIds.has(m.subjectId)))
      .map((m) => m.subjectId)
    const answers = withSubjects ? (ahead ?? settings.data)?.semesterId : null
    save.mutate(
      // The subjects alone leave the group as it is.
      { groupId: edit ? null : groupId, picks, drops, answers: answers ?? null },
      {
        onSuccess: () => {
          haptic('success')
          snack(
            edit
              ? t('setup.subjectsSaved')
              : ahead
                ? t('setup.ahead.saved', { number: ahead.number })
                : t('setup.saved'),
          )
          onSaved()
        },
      },
    )
  }

  const row = (subject: ChoiceSubject) => {
    const pick = pickOf(subject)
    const picked = subject.offers.find((o) => o.id === pick.slot)
    const needsTime = pick.on && subject.offers.length > 1
    // Its picked time went when the faculty moved it.
    const isMoved =
      needsTime && !picked && chosenHere.some((m) => m.subjectId === subject.id && m.pickTimeAgain)
    const summary = picked
      ? describe(picked).when
      : needsTime
        ? t(isMoved ? 'setup.subjects.timeMoved' : 'setup.subjects.pickTime')
        : pick.on || subject.choice === 'pickSlot'
          ? t('setup.subjects.noTimeNeeded')
          : t('setup.subjects.timesToPick', { count: subject.offers.length })
    const isMissing = missing.includes(subject.id)
    return (
      <ul
        key={subject.id}
        id={`subject-${subject.id}`}
        tabIndex={-1}
        aria-label={subject.name}
        className="cp-list outline-none"
      >
        <li>
          {subject.choice === 'optional' ? (
            <SwitchRow
              checked={pick.on}
              onChange={(on) => {
                setPick(subject, { ...pick, on })
                // Turning on a subject with several times asks for one at once.
                if (on && subject.offers.length > 1 && !pick.slot) setPicking(subject)
              }}
              label={subject.name}
              supporting={summary}
            />
          ) : (
            <div className="cp-item cp-item--three">
              <span className="cp-item-body">
                <span className="text-body-l">{subject.name}</span>
                <span
                  className={`text-body-m ${isMissing || isMoved ? 'text-error' : 'text-on-surface-variant'}`}
                >
                  {summary}
                </span>
              </span>
            </div>
          )}
        </li>
        {needsTime && (
          <li className="cp-item justify-between py-1 pl-4">
            <span className={`text-body-m ${isMissing ? 'text-error' : 'text-on-surface-variant'}`}>
              {isMissing
                ? t('setup.subjects.timeNeeded')
                : picked
                  ? describe(picked).details
                  : t('setup.subjects.timesOffered', { count: subject.offers.length })}
            </span>
            <Button variant="text" size="sm" onClick={() => setPicking(subject)}>
              {picked ? t('setup.subjects.changeTime') : t('setup.subjects.chooseTime')}
            </Button>
          </li>
        )}
      </ul>
    )
  }

  let body
  if (waitingOffline(choices) || waitingOffline(mine) || waitingOffline(before)) {
    body = <NothingSaved />
  } else if (choices.isPending || mine.isPending || before.isLoading) {
    body = <ListSkeleton />
  } else if ([choices, mine, before].some((query) => query.isError && !query.data)) {
    body = (
      <LoadError
        retrying={choices.isFetching || mine.isFetching || before.isFetching}
        onRetry={() => {
          void choices.refetch()
          void mine.refetch()
          if (before.isError) void before.refetch()
        }}
      >
        {t('setup.subjectsLoadFailed')}
      </LoadError>
    )
  } else if (subjects.length === 0) {
    body = (
      <EmptyState icon="checklist" title={t('setup.subjects.none')}>
        {t('setup.subjects.noneAbout')}
      </EmptyState>
    )
  } else {
    const chosen = optional.filter((s) => pickOf(s).on).length
    body = (
      <>
        {mustPick.length > 0 && (
          <section aria-labelledby="setup-pick-slot">
            <SectionTitle id="setup-pick-slot">{t('setup.subjects.everyonePicks')}</SectionTitle>
            <div className="flex flex-col gap-2">{mustPick.map(row)}</div>
          </section>
        )}
        {optional.length > 0 && (
          <section aria-labelledby="setup-optional">
            <SectionTitle id="setup-optional" count={chosen}>
              {t('setup.subjects.optional')}
            </SectionTitle>
            <div className="flex flex-col gap-2">{optional.map(row)}</div>
            {/* Said, not left open: until then the app asks for them. */}
            {chosen === 0 && (
              <Button
                variant="text"
                icon="check"
                className="mt-2"
                disabled={save.isPending}
                onClick={() => finish(true, true)}
              >
                {t('setup.subjects.takeNone')}
              </Button>
            )}
          </section>
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col">
      <p className="m-0 px-1 text-body-l text-on-surface-variant">
        {edit ? t('setup.subjects.aboutEdit') : t('setup.subjects.about')}
      </p>
      {gone.length > 0 && (
        <Banner tone="info" role="status" className="mt-4">
          {t('setup.subjects.noLongerOffered', {
            subjects: gone.map((s) => s.name).join(', '),
          })}
        </Banner>
      )}
      {body}
      {fixed.length > 0 && (
        <p className="m-0 mt-4 px-1 text-body-s text-on-surface-variant">
          {t('setup.subjects.fixed', {
            count: fixed.length,
            subjects: fixed.map((s) => s.name).join(', '),
          })}
        </p>
      )}
      {missing.length > 0 && (
        <Banner tone="error" role="alert" className="mt-4">
          {t('setup.subjects.missingTime', {
            subjects: subjects
              .filter((s) => missing.includes(s.id))
              .map((s) => s.name)
              .join(', '),
          })}
        </Banner>
      )}
      {save.isError && (
        <Banner tone="error" role="alert" className="mt-4">
          {waitMessage(save.error) ?? t('setup.saveFailed')}
        </Banner>
      )}
      <div className="mt-8 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {!edit && (
          <Button variant="text" disabled={save.isPending} onClick={() => finish(false)}>
            {t('setup.skip')}
          </Button>
        )}
        <Button size="lg" icon="check" loading={save.isPending} onClick={() => finish(true)}>
          {edit ? t('setup.save') : t('setup.done')}
        </Button>
      </div>

      <Modal
        open={picking !== null}
        onClose={() => setPicking(null)}
        variant="sheet"
        title={t('setup.subjects.timeTitle')}
        description={picking?.name}
      >
        {picking && (
          <>
            <div
              role="radiogroup"
              aria-label={t('setup.subjects.timeTitle')}
              className="cp-list"
              onKeyDown={radioFocusKeyDown}
            >
              {picking.offers.map((offer, index) => {
                const on = pickOf(picking).slot === offer.id
                const { when, details } = describe(offer)
                return (
                  <button
                    key={offer.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={radioTabIndex(
                      on,
                      index,
                      picking.offers.some((o) => o.id === pickOf(picking).slot),
                    )}
                    data-autofocus={on || undefined}
                    className={`cp-item cp-item--three cp-state ${on ? 'cp-item--selected' : ''}`}
                    onClick={() => {
                      haptic('selection')
                      setPick(picking, { on: true, slot: offer.id })
                      setPicking(null)
                    }}
                  >
                    <span className="cp-radio" aria-hidden="true" />
                    <span className="cp-item-body">
                      <span className="text-body-l tabular-nums first-letter:uppercase">
                        {when}
                      </span>
                      <span className="text-body-m text-on-surface-variant">{details}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            <ModalActions>
              <Button variant="text" onClick={() => setPicking(null)}>
                {t('common.close')}
              </Button>
            </ModalActions>
          </>
        )}
      </Modal>
    </div>
  )
}

function ListSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('setup.loading')} className="flex flex-col gap-0.5 pt-4">
      <Skeleton className="h-18 rounded-t-lg-inc rounded-b-xs" />
      <Skeleton className="h-18 rounded-xs" />
      <Skeleton className="h-18 rounded-xs" />
      <Skeleton className="h-18 rounded-t-xs rounded-b-lg-inc" />
    </div>
  )
}
