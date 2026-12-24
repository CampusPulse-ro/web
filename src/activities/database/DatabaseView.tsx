import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { sendOnce } from '../../api/once'
import { useWaitMessage } from '../../auth/codeFlow'
import { waitingOffline } from '../../api/queryState'
import { cvProblemOf } from '../../api/useCampusVirtualActivities'
import {
  addDatabaseEntry,
  countEntries,
  refreshDatabase,
  useCvDatabase,
  useCvDatabaseEntries,
  type CvDatabase,
  type CvDatabaseEntry,
  type CvDatabaseField,
  type CvDatabaseValue,
  type CvDatabaseValueInput,
} from '../../api/useCvDatabases'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { NothingSaved } from '../../components/LoadStates'
import { Modal, ModalActions } from '../../components/Modal'
import { SavedDataNotice } from '../../components/SavedDataNotice'
import { Skeleton } from '../../components/Skeleton'
import { useSnackbar } from '../../components/snackbarContext'
import { useDateTimeFormat } from '../../i18n/format'
import { FileRow, HtmlContent } from '../assign/Intro'
import { CvLink } from '../CvLink'
import { CvNotice } from '../CvNotice'
import { dateTimeOptions } from '../dates'
import { webAddress } from '../../addresses'

/** One field's value as the form holds it. */
interface Draft {
  value?: string
  values?: string[]
}

/**
 * A database activity in its panel (api #107): the intro, Add entry when the student may (a form
 * with the fields CampusPulse can fill, sent behind two steps), or why not: a database that needs a
 * file, a picture or a location in each entry is added to on Campus Virtual. Then the entries, 20 a
 * page, each value by its field's kind (files open in the file viewer).
 */
export function DatabaseView({ cmid }: { cmid: number }) {
  const { t } = useTranslation()
  const database = useCvDatabase(cmid)
  const [adding, setAdding] = useState(false)
  const [page, setPage] = useState(1)

  if (waitingOffline(database)) return <NothingSaved />
  if (database.isPending)
    return (
      <div role="status" aria-label={t('database.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    )
  const data = database.data
  if (!data)
    return (
      <CvNotice
        problem={cvProblemOf(database.error) ?? 'failed'}
        context="activity"
        onRetry={() => void database.refetch()}
        retrying={database.isFetching}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <SavedDataNotice query={database} />
      {data.introHtml && <HtmlContent html={data.introHtml} />}
      {adding ? (
        <EntryForm
          database={data}
          onDone={(added) => {
            setAdding(false)
            if (added) setPage(1)
          }}
        />
      ) : (
        <AddCard database={data} onAdd={() => setAdding(true)} />
      )}
      <Entries database={data} page={page} onPage={setPage} />
    </div>
  )
}

/** Add entry, or why not (Campus Virtual's reason; a file, picture or location field: there). */
function AddCard({ database, onAdd }: { database: CvDatabase; onAdd: () => void }) {
  const { t } = useTranslation()
  const lines = [
    database.reason ? t(`database.reason.${database.reason}`) : null,
    database.maxEntries !== null
      ? t('database.yours', { count: database.myEntries, max: database.maxEntries })
      : database.myEntries > 0
        ? t('database.yoursNoMax', { count: database.myEntries })
        : null,
    database.entriesBeforeViewing > 0
      ? t('database.beforeViewing', { count: database.entriesBeforeViewing })
      : null,
    database.canAdd && database.needsApproval ? t('database.needsApproval') : null,
  ].filter((line): line is string => !!line)
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
      {lines.map((line) => (
        <p key={line} className="m-0 flex items-start gap-2 text-body-m">
          <Icon name="info" size={18} className="mt-0.5 flex-none text-on-surface-variant" />
          {line}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {database.canAdd && (
          <Button icon="add" onClick={onAdd}>
            {t('database.add')}
          </Button>
        )}
        <CvLink href={database.cvUrl} variant={database.canAdd ? 'text' : 'tonal'} />
      </div>
    </div>
  )
}

/**
 * The new entry: the fields CampusPulse fills (a file, picture or location is left out; an
 * optional one stays empty), checked by the API field by field, added behind two steps.
 */
function EntryForm({
  database,
  onDone,
}: {
  database: CvDatabase
  onDone: (added: boolean) => void
}) {
  const { t } = useTranslation()
  const waitMessage = useWaitMessage()
  const snack = useSnackbar()
  const titleId = useId()
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const [problems, setProblems] = useState<Record<number, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [busy, setBusy] = useState(false)
  const root = useRef<HTMLFormElement>(null)
  const fillable = database.fields.filter((field) => field.canFill)
  const left = database.fields.filter((field) => !field.canFill)

  const values = (): CvDatabaseValueInput[] =>
    fillable.flatMap((field): CvDatabaseValueInput[] => {
      const draft = drafts[field.id]
      if (field.kind === 'checkboxes' || field.kind === 'multiMenu')
        return draft?.values?.length ? [{ fieldId: field.id, values: draft.values }] : []
      return draft?.value?.trim() ? [{ fieldId: field.id, value: draft.value }] : []
    })

  const focusFirst = (found: Record<number, string>) => {
    const first = Object.keys(found)[0]
    if (!first) return
    window.requestAnimationFrame(() => {
      const element = root.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)
      element?.scrollIntoView({ block: 'center' })
      element?.focus({ preventScroll: true })
    })
  }

  const ask = () => {
    setFailure(null)
    const found: Record<number, string> = {}
    for (const field of fillable) {
      const draft = drafts[field.id]
      const filled = draft?.values?.length || draft?.value?.trim()
      if (field.required && !filled) found[field.id] = t('database.problem.required')
    }
    setProblems(found)
    if (Object.keys(found).length > 0) return focusFirst(found)
    setStep(1)
  }

  const add = async () => {
    setBusy(true)
    const entry = values()
    try {
      const sent = await sendOnce(
        `database:${database.cmid}`,
        JSON.stringify(entry),
        () => countEntries(database.cmid),
        () => addDatabaseEntry(database.cmid, entry),
      )
      setStep(0)
      // Also when it is an earlier one that arrived: the list has it now.
      if (sent === 'done' || sent === 'earlier') refreshDatabase(database.cmid)
      if (sent !== 'done') return setFailure(t(`database.notAdded.${sent}`))
      snack(t('database.added'))
      onDone(true)
    } catch (error) {
      setStep(0)
      const body = (error instanceof ApiError ? error.body : null) as {
        inputProblems?: { kind?: string; fieldId?: number | null; max?: number }[]
        reasons?: string[]
        reason?: string | null
        detail?: string
      } | null
      if (error instanceof ApiError && error.type === 'campus-virtual-invalid-input') {
        const found: Record<number, string> = {}
        for (const item of body?.inputProblems ?? [])
          if (item.fieldId != null)
            found[item.fieldId] =
              item.kind === 'required'
                ? t('database.problem.required')
                : item.kind === 'tooLong'
                  ? t('database.problem.tooLong', { count: item.max ?? 0 })
                  : t('database.problem.answer')
        setProblems(found)
        if (Object.keys(found).length > 0) return focusFirst(found)
      }
      setFailure(
        error instanceof ApiError &&
          error.type === 'campus-virtual-write-refused' &&
          body?.reasons?.length
          ? body.reasons.join(' ')
          : error instanceof ApiError && error.type === 'campus-virtual-not-allowed'
            ? body?.reason === 'needsCampusVirtual'
              ? t('database.reason.needsCampusVirtual')
              : (body?.detail ?? t('database.notAllowed'))
            : (waitMessage(error) ?? t('database.addFailed')),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      ref={root}
      aria-labelledby={titleId}
      noValidate
      className="flex flex-col gap-4 rounded-xl bg-surface-container p-4"
      onSubmit={(event) => {
        event.preventDefault()
        ask()
      }}
    >
      <h3 id={titleId} className="m-0 text-title-m">
        {t('database.newEntry')}
      </h3>
      {failure && (
        <Banner tone="error" role="alert">
          {failure}
        </Banner>
      )}
      {fillable.map((field) => (
        <FieldInput
          key={field.id}
          field={field}
          draft={drafts[field.id] ?? {}}
          problem={problems[field.id] ?? null}
          disabled={busy}
          onDraft={(draft) => {
            setDrafts((current) => ({ ...current, [field.id]: draft }))
            if (problems[field.id])
              setProblems((current) => {
                const rest = { ...current }
                delete rest[field.id]
                return rest
              })
          }}
        />
      ))}
      {left.length > 0 && (
        <p className="m-0 flex items-start gap-2 text-body-s text-on-surface-variant">
          <Icon name="info" size={16} className="mt-0.5 flex-none" />
          {t('database.leftOut', { fields: left.map((field) => field.name).join(', ') })}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="text" type="button" disabled={busy} onClick={() => onDone(false)}>
          {t('database.cancel')}
        </Button>
        <Button icon="add" type="submit" loading={busy}>
          {t('database.addEntry')}
        </Button>
      </div>

      <Modal
        open={step > 0}
        onClose={() => !busy && setStep(0)}
        title={
          step === 1
            ? t('database.confirm.title', { name: database.name })
            : t('database.confirm.finalTitle')
        }
        icon="add"
        variant="dialog"
        busy={busy}
      >
        <p className="m-0 text-body-m text-on-surface-variant">
          {step === 1
            ? database.needsApproval
              ? t('database.confirm.bodyApproval')
              : t('database.confirm.body')
            : t('database.confirm.final')}
        </p>
        <ModalActions>
          {step === 1 ? (
            <>
              <Button variant="text" data-autofocus onClick={() => setStep(0)}>
                {t('database.confirm.back')}
              </Button>
              <Button onClick={() => setStep(2)}>{t('database.confirm.continue')}</Button>
            </>
          ) : (
            <>
              <Button variant="text" data-autofocus disabled={busy} onClick={() => setStep(1)}>
                {t('database.confirm.back')}
              </Button>
              <Button icon="add" loading={busy} onClick={() => void add()}>
                {t('database.addEntry')}
              </Button>
            </>
          )}
        </ModalActions>
      </Modal>
    </form>
  )
}

/** A field's control by its kind, with its description, Required and what's wrong. */
function FieldInput({
  field,
  draft,
  problem,
  disabled,
  onDraft,
}: {
  field: CvDatabaseField
  draft: Draft
  problem: string | null
  disabled: boolean
  onDraft: (draft: Draft) => void
}) {
  const { t } = useTranslation()
  const labelId = useId()
  const inputId = useId()
  const errorId = useId()
  const hintId = useId()
  const name = useId()
  const described =
    [problem ? errorId : null, field.description ? hintId : null].filter(Boolean).join(' ') ||
    undefined
  const common = {
    id: inputId,
    'aria-describedby': described,
    'aria-invalid': problem ? true : undefined,
    disabled,
  }
  const several = field.kind === 'checkboxes' || field.kind === 'multiMenu'
  const chosen = several ? (draft.values ?? []) : draft.value ? [draft.value] : []
  let control
  if (field.kind === 'menu')
    control = (
      <select
        {...common}
        value={draft.value ?? ''}
        onChange={(event) => onDraft({ value: event.target.value || undefined })}
        className="cp-field max-w-md"
      >
        <option value="">{t('database.choose')}</option>
        {field.options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    )
  else if (field.kind === 'radioButtons' || several)
    control = (
      <div className="cp-list" role={several ? 'group' : 'radiogroup'} aria-labelledby={labelId}>
        {field.options.map((option) => (
          <label
            key={option}
            className={`cp-item cp-state py-3 ${disabled ? '' : 'cursor-pointer'}`}
          >
            <input
              type={several ? 'checkbox' : 'radio'}
              name={name}
              checked={chosen.includes(option)}
              disabled={disabled}
              onChange={() =>
                onDraft(
                  several
                    ? {
                        values: chosen.includes(option)
                          ? chosen.filter((value) => value !== option)
                          : [...chosen, option],
                      }
                    : { value: option },
                )
              }
              className="size-5 flex-none accent-[var(--color-primary)]"
            />
            <span className="cp-item-body text-body-l">{option}</span>
          </label>
        ))}
      </div>
    )
  else if (field.kind === 'textArea')
    control = (
      <textarea
        {...common}
        rows={4}
        value={draft.value ?? ''}
        onChange={(event) => onDraft({ value: event.target.value })}
        className="cp-field resize-y"
      />
    )
  else
    control = (
      <input
        {...common}
        type={field.kind === 'date' ? 'date' : field.kind === 'url' ? 'url' : 'text'}
        inputMode={field.kind === 'number' ? 'decimal' : undefined}
        value={draft.value ?? ''}
        onChange={(event) => onDraft({ value: event.target.value })}
        className={`cp-field ${field.kind === 'number' || field.kind === 'date' ? 'max-w-56' : ''}`}
      />
    )
  return (
    <div className="flex flex-col gap-1.5 outline-none" data-field={field.id} tabIndex={-1}>
      {/* A control of its own has a real label; a list of choices is a group named by it. */}
      {field.kind === 'radioButtons' || several ? (
        <span id={labelId} className="text-label-l">
          {field.name}
          {field.required && (
            <span className="ml-2 font-normal text-on-surface-variant">
              {t('database.required')}
            </span>
          )}
        </span>
      ) : (
        <label id={labelId} htmlFor={inputId} className="text-label-l">
          {field.name}
          {field.required && (
            <span className="ml-2 font-normal text-on-surface-variant">
              {t('database.required')}
            </span>
          )}
        </label>
      )}
      {control}
      {problem && (
        <p id={errorId} className="m-0 flex items-start gap-1.5 text-body-s text-error">
          <Icon name="error" size={16} className="mt-px" />
          {problem}
        </p>
      )}
      {field.description && (
        <p id={hintId} className="m-0 text-body-s text-on-surface-variant">
          {field.description}
        </p>
      )}
    </div>
  )
}

/** The entries, 20 a page, newest as Campus Virtual orders them. */
function Entries({
  database,
  page,
  onPage,
}: {
  database: CvDatabase
  page: number
  onPage: (page: number) => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  const entries = useCvDatabaseEntries(database.cmid, page)
  const data = entries.data
  const top = useRef<HTMLHeadingElement>(null)
  const go = (next: number) => {
    onPage(next)
    top.current?.scrollIntoView({ block: 'start' })
    top.current?.focus({ preventScroll: true })
  }
  const pages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h3
        ref={top}
        id={titleId}
        tabIndex={-1}
        className="m-0 flex items-baseline gap-2 text-title-m outline-none"
      >
        {t('database.entries')}
        {data && (
          <span className="text-body-m font-normal text-on-surface-variant tabular-nums">
            {data.total}
          </span>
        )}
      </h3>
      {entries.isPending ? (
        <div role="status" aria-label={t('database.loadingEntries')}>
          <Skeleton className="h-32 rounded-xl" />
        </div>
      ) : !data ? (
        <CvNotice
          problem={cvProblemOf(entries.error) ?? 'failed'}
          context="activity"
          onRetry={() => void entries.refetch()}
          retrying={entries.isFetching}
        />
      ) : data.entries.length === 0 ? (
        <p className="m-0 text-body-m text-on-surface-variant">{t('database.noEntries')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {data.entries.map((entry) => (
            <li key={entry.id}>
              <EntryCard entry={entry} fields={database.fields} />
            </li>
          ))}
        </ul>
      )}
      {data && pages > 1 && (
        <nav aria-label={t('database.pages')} className="flex items-center justify-between gap-2">
          <Button
            variant="tonal"
            icon="arrowBack"
            disabled={page <= 1}
            onClick={() => go(page - 1)}
          >
            {t('database.previous')}
          </Button>
          <span className="text-body-m text-on-surface-variant tabular-nums">
            {t('database.pageOf', { page, pages })}
          </span>
          <Button
            variant="tonal"
            icon="arrowForward"
            disabled={page >= pages}
            onClick={() => go(page + 1)}
          >
            {t('database.next')}
          </Button>
        </nav>
      )}
    </section>
  )
}

/** An entry: who and when, then each field's value as its kind shows it. */
function EntryCard({ entry, fields }: { entry: CvDatabaseEntry; fields: CvDatabaseField[] }) {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  const byId = new Map(entry.values.map((value) => [value.fieldId, value]))
  return (
    <article className="flex flex-col gap-3 rounded-xl bg-surface-container p-4">
      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-m text-on-surface-variant">
        <span className="text-title-s text-on-surface">{entry.author}</span>
        {entry.createdAt && (
          <span>{format.custom(Date.parse(entry.createdAt), dateTimeOptions)}</span>
        )}
        {entry.mine && (
          <span className="cp-chip cp-chip--small bg-secondary-container text-on-secondary-container">
            {t('database.mine')}
          </span>
        )}
        {entry.awaitingApproval && (
          <span className="cp-chip cp-chip--small bg-tertiary-container text-on-tertiary-container">
            {t('database.awaitingApproval')}
          </span>
        )}
      </p>
      <dl className="m-0 flex flex-col gap-2">
        {fields
          .filter((field) => byId.has(field.id))
          .map((field) => (
            <div key={field.id} className="flex flex-col gap-0.5">
              <dt className="text-label-m text-on-surface-variant">{field.name}</dt>
              <dd className="m-0">
                <Value value={byId.get(field.id)!} field={field} />
              </dd>
            </div>
          ))}
      </dl>
    </article>
  )
}

function Value({ value, field }: { value: CvDatabaseValue; field: CvDatabaseField }) {
  const format = useDateTimeFormat()
  if (value.files?.length)
    return (
      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={field.name}>
        {value.files.map((file) => (
          <FileRow key={file.fileId} file={file} />
        ))}
      </ul>
    )
  if (value.html) return <HtmlContent html={value.html} lines={4} className="text-body-m" />
  if (value.values?.length) return <span className="text-body-l">{value.values.join(', ')}</span>
  if (value.date)
    return (
      <span className="text-body-l">
        {format.custom(Date.parse(`${value.date}T12:00:00`), {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
      </span>
    )
  if (field.kind === 'url' && webAddress(value.text))
    return (
      <a
        href={webAddress(value.text)}
        target="_blank"
        rel="noopener noreferrer"
        className="cp-link break-all"
      >
        {value.text}
      </a>
    )
  return <span className="text-body-l break-words">{value.text}</span>
}
