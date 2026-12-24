import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, type Deadline } from '../api/client'
import {
  useCreateDeadline,
  useDeleteDeadline,
  useUpdateDeadline,
  type DeadlineInput,
} from '../api/useDeadlines'
import { useWaitMessage } from '../auth/codeFlow'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Modal, ModalActions } from '../components/Modal'
import { useSnackbar } from '../components/snackbarContext'
import { TextArea, TextField } from '../components/TextField'
import { haptic } from '../design/haptics'
import { campusDate, campusInstant, campusTime } from '../i18n/format'

/** The API's limits (api README, "Manual deadlines"). */
const limits = { title: 200, course: 200, notes: 2000 }

/** What the sheet is doing: adding one, changing one, or closed. */
export type Editing = { mode: 'add' } | { mode: 'edit'; deadline: Deadline } | null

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
export function DeadlineSheet({
  editing,
  onClose,
  onDeleted,
}: {
  editing: Editing
  onClose: () => void
  /** After a delete, besides closing (a panel showing it closes too). */
  onDeleted?: (deadline: Deadline) => void
}) {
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
                {t('deadlines.form.campusTime')} {t('deadlines.form.noNotification')}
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
        onDeleted={(deadline) => {
          setDeleting(null)
          onClose()
          onDeleted?.(deadline)
        }}
      />
    </>
  )
}

/** Asks before deleting, naming the deadline. */
export function DeleteDeadline({
  deadline,
  onCancel,
  onDeleted,
}: {
  deadline: Deadline | null
  onCancel: () => void
  onDeleted: (deadline: Deadline) => void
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
                onDeleted(deadline)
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
