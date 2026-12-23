import { AnimatePresence, m } from 'motion/react'
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { waitingOffline } from '../api/queryState'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { useNavigate } from 'react-router-dom'
import { FILE_ICON, kindOfFile } from '../activities/assign/files'
import { useCourseLooks } from '../activities/courseLook'
import { KIND_ICON, kindOf } from '../activities/kinds'
import { cmRef, fileRef } from '../activities/refs'
import { rememberFiles } from '../files/meta'
import { useCvSearch, type CvSearchResult } from '../api/useCvCourses'
import { Icon, type IconName } from '../components/Icon'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { springs } from '../design/motion'
import { useWorkspace } from '../workspace/context'
import { coursePath } from './model'

/** Results shown before "See all". */
const FIRST = 8

const RESULT_ICON: Record<CvSearchResult['kind'], IconName> = {
  course: 'menuBook',
  section: 'viewAgenda',
  activity: 'event',
  file: 'description',
  label: 'article',
}

function iconOf(result: CvSearchResult): IconName {
  if (result.kind === 'activity' && result.modName) return KIND_ICON[kindOf(result.modName)]
  if (result.kind === 'file') return FILE_ICON[kindOfFile(result.name)]
  return RESULT_ICON[result.kind]
}

/** Where a section or an item is on its course's page, for the address. */
function placeParams(result: CvSearchResult): string {
  if (result.kind === 'section') return `?section=${encodeURIComponent(result.name)}`
  if (result.cmid !== null) return `?at=${result.cmid}`
  return ''
}

/**
 * Search over every course the student has (`courses-ux/01` §1.4): a combobox whose results drop
 * down under the field (grouped by course, the first eight, then See all), typed with a short
 * pause, the previous results kept while new ones load. ↑/↓ move, Enter opens, Esc closes, `/`
 * jumps to the field. A result opens in place: an activity in a panel, a file through its link,
 * a course, section or label on the course's page. `inline` (the phone): the results take the
 * page under the field instead of dropping over it.
 */
export function CourseSearch({
  enabled,
  inline = false,
  onActive,
}: {
  enabled: boolean
  inline?: boolean
  /** The field has a query: the page can step aside for the results. */
  onActive?: (active: boolean) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const ws = useWorkspace()
  const looks = useCourseLooks()
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const [active, setActive] = useState(0)
  const search = useCvSearch(query, enabled)

  // Typing settles for 150 ms before asking.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(value), 150)
    return () => window.clearTimeout(timer)
  }, [value])

  const ready = query.trim().length >= 2
  useEffect(() => onActive?.(open && ready), [open, ready, onActive])

  // `/` anywhere outside a field goes to the search.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // A press outside closes the results.
  useEffect(() => {
    if (!open || inline) return
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [open, inline])

  const results = useMemo(() => (ready ? (search.data?.results ?? []) : []), [ready, search.data])
  const shown = all ? results : results.slice(0, FIRST)
  // Grouped by course, in the order the results came.
  const groups = useMemo(() => {
    const map = new Map<number, { name: string; items: CvSearchResult[] }>()
    for (const result of shown) {
      const group = map.get(result.courseId) ?? { name: result.courseName, items: [] }
      group.items.push(result)
      map.set(result.courseId, group)
    }
    return [...map.entries()]
  }, [shown])
  const flat = groups.flatMap(([, group]) => group.items)
  const more = results.length > FIRST && !all
  const total = results.length + (search.data?.more ? 1 : 0)

  const openResult = (result: CvSearchResult, from: HTMLElement) => {
    setOpen(false)
    if (result.kind === 'activity' && result.cmid !== null) {
      ws.open(cmRef(result.cmid), from)
      return
    }
    if (result.kind === 'file' && result.fileId) {
      rememberFiles([
        {
          fileId: result.fileId,
          name: result.name,
          mimeType: null,
          size: null,
          modifiedAt: null,
          courseId: result.courseId,
          cmid: result.cmid,
        },
      ])
      ws.open(fileRef(result.fileId), from)
      return
    }
    navigate(coursePath(result.courseId) + placeParams(result))
  }

  const optionId = (index: number) => `${listId}-${index}`
  // Open once there's something to say: results, an error, or (offline) that it waits (#115).
  const expanded =
    open && ready && (search.data !== undefined || search.isError || waitingOffline(search))

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive((index) => Math.min(index + 1, flat.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      const result = flat[active]
      if (!expanded || !result) return
      event.preventDefault()
      const element = document.getElementById(optionId(active))
      openResult(result, element ?? event.currentTarget)
    } else if (event.key === 'Escape') {
      if (expanded) {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
      } else if (value) {
        event.preventDefault()
        setValue('')
      }
    }
  }

  const list = (
    <div
      className={
        inline
          ? 'flex flex-col'
          : 'flex max-h-[min(70vh,560px)] flex-col overflow-y-auto rounded-xl bg-surface-container-high py-2 shadow-elevation-2'
      }
    >
      {waitingOffline(search) ? (
        <NothingSaved className="px-4" />
      ) : search.isError && !search.data ? (
        <LoadError
          className={inline ? '' : 'mx-2'}
          onRetry={() => void search.refetch()}
          retrying={search.isFetching}
        >
          {t('courses.search.failed')}
        </LoadError>
      ) : flat.length === 0 ? (
        <p className="m-0 px-4 py-3 text-body-m text-on-surface-variant">
          {t('courses.search.none', { q: query.trim() })}
        </p>
      ) : (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('courses.search.results')}
          className="m-0 list-none p-0"
        >
          {groups.map(([courseId, group]) => {
            const look = looks({ id: courseId, shortName: '', fullName: group.name })
            return (
              <li key={courseId} role="presentation">
                <p
                  role="presentation"
                  className="m-0 truncate px-4 pt-2 pb-1 text-label-m text-on-surface-variant"
                >
                  {group.name}
                </p>
                <ul role="presentation" className="m-0 list-none p-0">
                  {group.items.map((result) => {
                    const index = flat.indexOf(result)
                    const on = index === active
                    return (
                      <li
                        key={index}
                        id={optionId(index)}
                        role="option"
                        aria-selected={on}
                        className={`cp-state flex cursor-pointer items-center gap-3 px-4 py-2 ${
                          on ? 'bg-secondary-container text-on-secondary-container' : ''
                        }`}
                        onPointerMove={() => setActive(index)}
                        onClick={(event) => openResult(result, event.currentTarget)}
                      >
                        <Icon name={iconOf(result)} size={20} className="flex-none opacity-80" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-body-l">{result.name}</span>
                          <span className="truncate text-body-s text-on-surface-variant">
                            {[
                              result.kind === 'activity' && result.modName
                                ? t(`activity.kind.${kindOf(result.modName)}`)
                                : t(`courses.search.kind.${result.kind}`),
                              result.excerpt,
                              result.sectionName,
                              look?.short,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </li>
            )
          })}
        </ul>
      )}
      {more && (
        <button
          type="button"
          className={`cp-state px-4 py-2 text-left text-label-l text-primary ${
            // Down to the list's very edge: a row passing under it showed below.
            inline
              ? 'mx-2 mt-1 rounded-full'
              : 'sticky -bottom-2 -mb-2 flex-none rounded-b-xl bg-surface-container-high px-6 pt-3 pb-4'
          }`}
          onClick={() => {
            setAll(true)
            input.current?.focus()
          }}
        >
          {t('courses.search.seeAll', { count: total })}
        </button>
      )}
    </div>
  )

  return (
    <div ref={box} className="relative w-full">
      <div className="cp-search flex h-12 items-center gap-3 rounded-full bg-surface-container-high pr-3 pl-4">
        <Icon name="search" size={22} className="flex-none text-on-surface-variant" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && flat[active] ? optionId(active) : undefined}
          aria-label={t('courses.search.label')}
          placeholder={t('courses.search.placeholder')}
          disabled={!enabled}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setOpen(true)
            setAll(false)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-body-l text-ellipsis outline-none placeholder:text-on-surface-variant [&::-webkit-search-cancel-button]:hidden"
        />
        {value ? (
          <button
            type="button"
            className="cp-icon-btn cp-state -mr-2 size-10"
            aria-label={t('courses.search.clear')}
            onClick={() => {
              setValue('')
              input.current?.focus()
            }}
          >
            <Icon name="close" size={20} />
          </button>
        ) : (
          !inline && (
            <kbd
              aria-hidden="true"
              className="rounded-sm border border-outline-variant px-1.5 font-sans text-label-m text-on-surface-variant"
            >
              {'/'}
            </kbd>
          )
        )}
      </div>
      <VisuallyHidden>
        <span role="status">
          {expanded && !search.isFetching
            ? t('courses.search.count', { count: results.length })
            : ''}
        </span>
      </VisuallyHidden>
      {inline ? (
        expanded && <div className="mt-2">{list}</div>
      ) : (
        <AnimatePresence>
          {expanded && (
            <m.div
              className="absolute inset-x-0 top-full z-30 mt-2"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ y: springs.spatialFast, opacity: springs.effectsFast }}
            >
              {list}
            </m.div>
          )}
        </AnimatePresence>
      )}
    </div>
  )
}
