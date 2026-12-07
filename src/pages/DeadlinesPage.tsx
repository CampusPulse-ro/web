import { AnimatePresence, m } from 'motion/react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ApiError, type Deadline } from '../api/client'
import {
  useCreateDeadline,
  useDeadlines,
  useDeleteDeadline,
  useSetDeadlineDone,
  useUpdateDeadline,
  type DeadlineInput,
} from '../api/useDeadlines'
import { useAuth } from '../auth'
import { useWaitMessage } from '../auth/codeFlow'
import { AccountButton } from '../components/AccountButton'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { DeadlineRow } from '../components/DeadlineRow'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { List, SectionTitle } from '../components/List'
import { Modal, ModalActions } from '../components/Modal'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { TextArea, TextField } from '../components/TextField'
import { TopAppBar } from '../components/TopAppBar'
import { haptic } from '../design/haptics'
import { useWindowClass } from '../design/media'
import { springs } from '../design/motion'
import {
  campusDate,
  campusInstant,
  campusTime,
  daysBetween,
  isoWeekday,
  useMinute,
} from '../i18n/format'

/** The API's limits (api README, "Manual deadlines"). */
const limits = { title: 200, course: 200, notes: 2000 }

type Bucket = 'overdue' | 'today' | 'tomorrow' | 'thisWeek' | 'later'
const buckets: readonly Bucket[] = ['overdue', 'today', 'tomorrow', 'thisWeek', 'later']

/** Which group a deadline that isn't done goes in, by the campus calendar. */
function bucketOf(dueAt: number, now: number): Bucket {
  if (dueAt < now) return 'overdue'
  const today = campusDate(now)
  const days = daysBetween(today, campusDate(dueAt))
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  // The rest of this week, up to Sunday.
  if (days <= 7 - isoWeekday(today)) return 'thisWeek'
  return 'later'
}

type Editing = { mode: 'add' } | { mode: 'edit'; deadline: Deadline } | null

/**
 * The student's own deadlines (`/me/deadlines`), grouped by how soon they're due: tick one off,
 * open it to change or delete it, add one. Campus Virtual's deadlines join them later (#50).
 */
export function DeadlinesPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { compact } = useWindowClass()
  const deadlines = useDeadlines()
  const now = useMinute()
  const snack = useSnackbar()
  // Kept here, not in the row: ticking moves the row to another group, which remounts it.
  const waitMessage = useWaitMessage()
  const setDone = useSetDeadlineDone((error) =>
    snack(waitMessage(error) ?? t('deadlines.doneFailed')),
  )
  const toggle = (deadline: Deadline, done: boolean) => {
    setDone.mutate({ id: deadline.id, done })
    if (done) {
      haptic('success')
      snack(t('deadlines.markedDone', { title: deadline.title }), {
        label: t('deadlines.undo'),
        onClick: () => setDone.mutate({ id: deadline.id, done: false }),
      })
    }
  }
  const [editing, setEditing] = useState<Editing>(null)
  const [showDone, setShowDone] = useState(false)

  const list = deadlines.data ?? []
  const open = list.filter((item) => !item.done)
  const done = list
    .filter((item) => item.done)
    .sort((a, b) => Date.parse(b.dueAt) - Date.parse(a.dueAt))
  const grouped = new Map<Bucket, Deadline[]>()
  for (const item of open) {
    const bucket = bucketOf(Date.parse(item.dueAt), now)
    grouped.set(bucket, [...(grouped.get(bucket) ?? []), item])
  }
  const add = () => setEditing({ mode: 'add' })
  const openDeadline = (deadline: Deadline) => setEditing({ mode: 'edit', deadline })

  return (
    <div className={compact ? '' : 'mx-auto max-w-180 px-6'}>
      <title>{t('pageTitle', { page: t('nav.deadlines') })}</title>
      <TopAppBar
        large={compact}
        title={t('deadlines.title')}
        subtitle={t('deadlines.subtitle')}
        actions={
          compact ? (
            <AccountButton />
          ) : (
            <Button variant="tonal" icon="add" className="mr-1" onClick={add}>
              {t('deadlines.addShort')}
            </Button>
          )
        }
      />

      <div className={`flex flex-col px-4 ${compact ? 'pb-24' : 'pb-8'}`}>
        <SavedDataNotice query={deadlines} className="mb-2" />

        {deadlines.isPending ? (
          deadlines.fetchStatus === 'paused' ? (
            // Offline, and nothing saved yet to show instead.
            <p role="status" className="m-0 py-6 text-body-l text-on-surface-variant">
              {t('saved.nothingYet')}
            </p>
          ) : (
            <div
              role="status"
              aria-label={t('deadlines.loading')}
              className="flex flex-col gap-0.5 pt-2"
            >
              <Skeleton className="mb-2 h-5 w-32" />
              <Skeleton className="h-18 rounded-t-lg-inc rounded-b-xs" />
              <Skeleton className="h-18 rounded-xs" />
              <Skeleton className="h-18 rounded-t-xs rounded-b-lg-inc" />
            </div>
          )
        ) : deadlines.isError && !deadlines.data ? (
          <Banner
            tone="error"
            role="alert"
            className="mt-2"
            action={
              <Button
                variant="text"
                size="sm"
                icon="refresh"
                onClick={() => void deadlines.refetch()}
                loading={deadlines.isFetching}
              >
                {t('deadlines.retry')}
              </Button>
            }
          >
            {t('deadlines.loadFailed')}
          </Banner>
        ) : list.length === 0 ? (
          <EmptyState
            icon="checklist"
            title={t('deadlines.emptyTitle')}
            action={
              <Button icon="add" onClick={add}>
                {t('deadlines.add')}
              </Button>
            }
          >
            {t('deadlines.emptyBody')}
          </EmptyState>
        ) : (
          <>
            {open.length === 0 && (
              <EmptyState icon="celebration" shape="sunny" title={t('deadlines.allDone')} />
            )}
            {buckets.map((bucket) => {
              const items = grouped.get(bucket)
              if (!items) return null
              return (
                <section key={bucket} aria-labelledby={`due-${bucket}`}>
                  <SectionTitle
                    id={`due-${bucket}`}
                    count={items.length}
                    danger={bucket === 'overdue'}
                    icon={bucket === 'overdue' ? 'warning' : undefined}
                  >
                    {t(`deadlines.groups.${bucket}`)}
                  </SectionTitle>
                  <List>
                    {items.map((item) => (
                      <li key={item.id}>
                        <DeadlineRow
                          deadline={item}
                          now={now}
                          onToggle={(value) => toggle(item, value)}
                          onOpen={() => openDeadline(item)}
                        />
                      </li>
                    ))}
                  </List>
                </section>
              )
            })}

            {done.length > 0 && (
              <section className="mt-6">
                <ul className="cp-list">
                  <li>
                    <button
                      type="button"
                      className="cp-item cp-item--past cp-state"
                      aria-expanded={showDone}
                      onClick={() => setShowDone((value) => !value)}
                    >
                      <span className="cp-item-lead">
                        <Icon name="doneAll" />
                      </span>
                      <span className="cp-item-body text-body-l text-on-surface-variant">
                        {t('deadlines.groups.doneCount', { count: done.length })}
                      </span>
                      <m.span
                        animate={{ rotate: showDone ? 180 : 0 }}
                        transition={springs.spatialFast}
                        className="grid text-on-surface-variant"
                      >
                        <Icon name="keyboardArrowDown" />
                      </m.span>
                    </button>
                  </li>
                  <AnimatePresence initial={false}>
                    {showDone &&
                      done.map((item) => (
                        <m.li
                          key={item.id}
                          className="overflow-hidden"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{
                            height: springs.spatialDefault,
                            opacity: springs.effectsDefault,
                          }}
                        >
                          <DeadlineRow
                            deadline={item}
                            now={now}
                            onToggle={(value) => toggle(item, value)}
                            onOpen={() => openDeadline(item)}
                          />
                        </m.li>
                      ))}
                  </AnimatePresence>
                </ul>
              </section>
            )}
          </>
        )}

        <p className="m-0 mt-8 flex items-start gap-2 px-1 text-body-s text-on-surface-variant">
          <Icon name="info" size={16} className="mt-px" />
          <span>
            {user?.uptLinked ? (
              t('deadlines.campusVirtualLater')
            ) : (
              <Trans
                t={t}
                i18nKey="deadlines.linkForCampusVirtual"
                components={{ link: <Link to="/profile" className="cp-link" /> }}
              />
            )}
          </span>
        </p>
      </div>

      {compact && (
        <button type="button" className="cp-fab cp-state" onClick={add}>
          <Icon name="add" />
          {t('deadlines.addShort')}
        </button>
      )}

      <DeadlineSheet editing={editing} onClose={() => setEditing(null)} />
    </div>
  )
}

interface FormState {
  title: string
  course: string
  date: string
  time: string
  notes: string
}

function initialForm(editing: Editing): FormState {
  if (editing?.mode === 'edit') {
    const { deadline } = editing
    return {
      title: deadline.title,
      course: deadline.course ?? '',
      date: campusDate(Date.parse(deadline.dueAt)),
      time: campusTime(Date.parse(deadline.dueAt)),
      notes: deadline.notes ?? '',
    }
  }
  return { title: '', course: '', date: campusDate(Date.now()), time: '23:59', notes: '' }
}

/**
 * Add or change a deadline: a side sheet on wide windows, a bottom sheet on the phone. Date and
 * time are campus time. An open deadline can also be deleted from here (after a confirmation).
 */
function DeadlineSheet({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const { t } = useTranslation()
  const waitMessage = useWaitMessage()
  const snack = useSnackbar()
  const create = useCreateDeadline()
  const update = useUpdateDeadline()
  const [form, setForm] = useState<FormState>(() => initialForm(editing))
  const [errors, setErrors] = useState<{ title?: string; due?: string }>({})
  const [shownFor, setShownFor] = useState<Editing>(editing)
  const [deleting, setDeleting] = useState<Deadline | null>(null)
  const dueId = useId()

  // A new add or edit starts from its own values (state reset while rendering, React's pattern).
  if (shownFor !== editing) {
    setShownFor(editing)
    if (editing) {
      setForm(initialForm(editing))
      setErrors({})
    }
  }
  // …and without the last one's error.
  const { reset: resetCreate } = create
  const { reset: resetUpdate } = update
  useEffect(() => {
    resetCreate()
    resetUpdate()
  }, [editing, resetCreate, resetUpdate])

  const saving = create.isPending || update.isPending
  const failure = create.error ?? update.error
  const set = (field: keyof FormState) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }))
  // While it closes, the sheet keeps showing what it showed.
  const mode = (editing ?? shownFor)?.mode ?? 'add'

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const title = form.title.trim()
    const dueAt = campusInstant(form.date, form.time)
    const next: typeof errors = {}
    if (!title) next.title = t('deadlines.form.titleRequired')
    if (!dueAt) next.due = t('deadlines.form.dueRequired')
    setErrors(next)
    if (next.title || next.due || !dueAt) return

    const input: DeadlineInput = {
      title,
      course: form.course.trim(),
      dueAt: dueAt.toISOString(),
      notes: form.notes.trim(),
    }
    const saved = (message: string) => () => {
      haptic('success')
      snack(message)
      onClose()
    }
    if (editing?.mode === 'edit')
      update.mutate({ id: editing.deadline.id, input }, { onSuccess: saved(t('deadlines.saved')) })
    else create.mutate(input, { onSuccess: saved(t('deadlines.added')) })
  }

  return (
    <>
      <Modal
        open={editing !== null}
        onClose={onClose}
        busy={saving}
        variant="side"
        title={mode === 'edit' ? t('deadlines.form.editTitle') : t('deadlines.form.addTitle')}
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <TextField
            label={t('deadlines.form.title')}
            value={form.title}
            onChange={(event) => set('title')(event.target.value)}
            maxLength={limits.title}
            placeholder={t('deadlines.form.titlePlaceholder')}
            required
            autoComplete="off"
            error={errors.title}
            data-autofocus
          />
          <TextField
            label={t('deadlines.form.course')}
            hint={t('deadlines.form.optional')}
            value={form.course}
            onChange={(event) => set('course')(event.target.value)}
            maxLength={limits.course}
            autoComplete="off"
          />
          <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0" aria-describedby={dueId}>
            <legend className="mb-1.5 p-0 text-label-l text-on-surface">
              {t('deadlines.form.due')}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label={
                  <span className="text-body-s text-on-surface-variant">
                    {t('deadlines.form.date')}
                  </span>
                }
                type="date"
                value={form.date}
                onChange={(event) => set('date')(event.target.value)}
                required
                inputClassName="tabular-nums"
                aria-invalid={errors.due ? true : undefined}
              />
              <TextField
                label={
                  <span className="text-body-s text-on-surface-variant">
                    {t('deadlines.form.time')}
                  </span>
                }
                type="time"
                value={form.time}
                onChange={(event) => set('time')(event.target.value)}
                required
                inputClassName="tabular-nums"
                aria-invalid={errors.due ? true : undefined}
              />
            </div>
            {errors.due ? (
              <p id={dueId} role="alert" className="m-0 text-body-s text-error">
                {errors.due}
              </p>
            ) : (
              <p id={dueId} className="m-0 text-body-s text-on-surface-variant">
                {t('deadlines.form.campusTime')}
              </p>
            )}
          </fieldset>
          <TextArea
            label={t('deadlines.form.notes')}
            hint={t('deadlines.form.optional')}
            value={form.notes}
            onChange={(event) => set('notes')(event.target.value)}
            maxLength={limits.notes}
            rows={3}
          />
          <p className="m-0 text-body-s text-on-surface-variant">{t('deadlines.form.private')}</p>

          {failure && (
            <Banner tone="error" role="alert">
              {failure instanceof ApiError && failure.type === 'deadline-limit'
                ? t('deadlines.form.limit')
                : (waitMessage(failure) ?? t('deadlines.saveFailed'))}
            </Banner>
          )}

          <ModalActions>
            {editing?.mode === 'edit' && (
              <Button
                variant="text-danger"
                icon="delete"
                className="sm:mr-auto"
                disabled={saving}
                onClick={() => setDeleting(editing.deadline)}
              >
                {t('deadlines.delete.confirm')}
              </Button>
            )}
            <Button variant="text" onClick={onClose} disabled={saving}>
              {t('deadlines.form.cancel')}
            </Button>
            <Button type="submit" loading={saving}>
              {mode === 'edit' ? t('deadlines.form.save') : t('deadlines.form.addSubmit')}
            </Button>
          </ModalActions>
        </form>
      </Modal>
      <DeleteDeadline
        deadline={deleting}
        onCancel={() => setDeleting(null)}
        onDeleted={() => {
          setDeleting(null)
          onClose()
        }}
      />
    </>
  )
}

/** Asks before deleting, naming the deadline. */
function DeleteDeadline({
  deadline,
  onCancel,
  onDeleted,
}: {
  deadline: Deadline | null
  onCancel: () => void
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const waitMessage = useWaitMessage()
  const snack = useSnackbar()
  const remove = useDeleteDeadline()
  const { reset } = remove
  useEffect(() => reset(), [deadline, reset])
  const [shown, setShown] = useState(deadline)
  if (deadline && deadline !== shown) setShown(deadline)

  return (
    <Modal
      open={deadline !== null}
      onClose={onCancel}
      busy={remove.isPending}
      variant="dialog"
      icon="delete"
      iconTone="error"
      title={t('deadlines.delete.title')}
      description={shown ? t('deadlines.delete.body', { title: shown.title }) : undefined}
    >
      {remove.isError && (
        <Banner tone="error" role="alert">
          {waitMessage(remove.error) ?? t('deadlines.delete.failed')}
        </Banner>
      )}
      <ModalActions>
        <Button variant="text" onClick={onCancel} disabled={remove.isPending} data-autofocus>
          {t('deadlines.form.cancel')}
        </Button>
        <Button
          variant="danger"
          loading={remove.isPending}
          onClick={() =>
            deadline &&
            remove.mutate(deadline.id, {
              onSuccess: () => {
                snack(t('deadlines.deleted'))
                onDeleted()
              },
            })
          }
        >
          {t('deadlines.delete.confirm')}
        </Button>
      </ModalActions>
    </Modal>
  )
}
