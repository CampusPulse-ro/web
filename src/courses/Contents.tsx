import { AnimatePresence, LayoutGroup, m } from 'motion/react'
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useSetSectionParts,
  type CvContents,
  type CvPart,
  type CvSection,
} from '../api/useCvCourses'
import { Icon } from '../components/Icon'
import { Reveal } from '../components/Reveal'
import { Segmented } from '../components/Segmented'
import { useSnackbar } from '../components/snackbarContext'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { haptic } from '../design/haptics'
import { springs } from '../design/motion'
import { useSemester } from '../timetable/api'
import { addDays, mondayOf } from '../timetable/dates'
import { useCampusNow } from '../timetable/hooks'
import { weekOf } from '../timetable/model'
import {
  allSections,
  blocksByPart,
  leavesOf,
  partCounts,
  subsectionsHolding,
  isThisWeekName,
  type Block,
} from './model'
import type { CvDue } from './due'
import { SectionBlock, type SectionContext } from './Sections'

type Choice = 'all' | CvPart

/** Where the page should go once its contents are on screen: an item, or a section by name. */
export interface ContentsFocus {
  cmid?: number
  section?: string
}

function stored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage blocked: the choice just isn't remembered
  }
}

/**
 * A course's sections as the API arranged them (`courses-ux/02` §2.7–2.8): by part (a switcher
 * with counts, part headings under All, "Wrong place?" and each section's "This section is…"), by
 * week (kind filter chips, This week), or as on Campus Virtual. The choice of part and which
 * subsections are open are remembered per course on this device.
 */
export const Contents = memo(function Contents({
  contents,
  courseId,
  dueByCmid,
  now,
  readOnly,
  wide,
  sticky,
  focus,
}: {
  contents: CvContents
  courseId: number
  dueByCmid: Map<number, CvDue>
  now: number
  readOnly: boolean
  /** Room for the segmented switcher (else filter chips that scroll sideways). */
  wide: boolean
  /** The chips stay under the app bar while the page scrolls (the phone). */
  sticky: boolean
  focus: ContentsFocus | null
}) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const setParts = useSetSectionParts(courseId)
  const semester = useSemester()
  const campusNow = useCampusNow()
  const partKey = `campuspulse.coursePart.${courseId}`
  const [choice, setChoice] = useState<Choice>(() => stored<Choice>(partKey, 'all'))
  const [previous, setPrevious] = useState<Choice>(choice)
  const [filter, setFilter] = useState<CvPart | null>(null)
  const [explaining, setExplaining] = useState(false)

  const counts = useMemo(() => partCounts(contents), [contents])
  const blocks = useMemo(() => blocksByPart(contents), [contents])
  const options: Choice[] = ['all', ...counts.map((c) => c.part).filter((p) => p !== 'info')]
  // A part with nothing left (after a re-tag) is gone: back to All.
  const current: Choice = contents.mode === 'parts' && options.includes(choice) ? choice : 'all'

  const pick = (next: Choice) => {
    setPrevious(current)
    setChoice(next)
    store(partKey, next)
  }

  // Subsections: open by default when they hold something new or due, and the most recent one.
  const openKey = `campuspulse.subsections.${courseId}`
  const [toggled, setToggled] = useState<Record<string, boolean>>(() => stored(openKey, {}))
  const defaults = useMemo(() => {
    const subs = allSections(contents).filter((section) =>
      contents.sections.every((top) => top.id !== section.id),
    )
    const open = new Set(
      subs
        .filter((section) =>
          leavesOf(section.items).some((item) => item.isNew || dueByCmid.has(item.cmid)),
        )
        .map((section) => section.id),
    )
    const last = subs.at(-1)
    if (last) open.add(last.id)
    return open
  }, [contents, dueByCmid])
  const isOpen = (id: number) => toggled[String(id)] ?? defaults.has(id)
  const setOpen = (ids: number[], value: boolean) =>
    setToggled((all) => {
      const next = { ...all, ...Object.fromEntries(ids.map((id) => [String(id), value])) }
      store(openKey, next)
      return next
    })

  // Going to an item or a section (a search result, a link): All, its subsections open (set
  // while rendering, once per target), then there.
  const focusKey = focus ? JSON.stringify(focus) : null
  const [focused, setFocused] = useState<string | null>(null)
  if (focusKey !== focused) {
    setFocused(focusKey)
    if (focus) {
      setChoice('all')
      const holding = focus.cmid !== undefined ? subsectionsHolding(contents, focus.cmid) : []
      if (holding.length)
        setToggled((all) => ({
          ...all,
          ...Object.fromEntries(holding.map((id) => [String(id), true])),
        }))
    }
  }
  const target =
    focus?.cmid !== undefined
      ? `item-${focus.cmid}`
      : focus?.section
        ? (() => {
            const section = allSections(contents).find((s) => s.name === focus.section)
            return section ? `section-${section.id}-own` : null
          })()
        : null
  useEffect(() => {
    if (!target) return
    // Once All and the opened subsections are on screen.
    const timer = window.setTimeout(() => {
      const element = document.getElementById(target)
      if (!element) return
      element.scrollIntoView({ block: 'center', behavior: 'smooth' })
      element.focus({ preventScroll: true })
      element.animate(
        [
          { boxShadow: 'inset 0 0 0 2px var(--color-primary)' },
          { boxShadow: 'inset 0 0 0 2px transparent' },
        ],
        { duration: 2000, easing: 'ease-in' },
      )
    }, 350)
    return () => window.clearTimeout(timer)
  }, [target, focusKey])

  const thisWeek = {
    week: weekOf(semester.data, campusNow.date),
    monday: mondayOf(campusNow.date),
    sunday: addDays(mondayOf(campusNow.date), 6),
  }
  const ctx: SectionContext = {
    courseId,
    dueOf: (cmid) => dueByCmid.get(cmid) ?? null,
    now,
    readOnly,
    isOpen,
    toggle: (id) => setOpen([id], !isOpen(id)),
    retag: readOnly ? null : (section, part) => retag(section, part),
    thisWeek: (section) => contents.mode === 'weeks' && isThisWeekName(section.name, thisWeek),
    filter: contents.mode === 'weeks' ? filter : null,
  }

  const retag = (section: CvSection, part: CvPart) => {
    if (section.part === part) return
    const before = section.retagged ? section.part : null
    haptic('selection')
    setParts.mutate(
      { sectionId: section.id, part },
      {
        onError: () => snack(t('course.section.retagFailed')),
        onSuccess: () =>
          snack(t('course.section.movedTo', { part: t(`course.parts.${part}`) }), {
            label: t('course.section.undo'),
            onClick: () => setParts.mutate({ sectionId: section.id, part: before }),
          }),
      },
    )
  }

  const block = (b: Block, level: 'h2' | 'h3') => (
    <m.div
      key={`${b.section.id}-${b.moved ? b.part : 'own'}`}
      layoutId={`section-${b.section.id}-${b.moved ? b.part : 'own'}`}
      layout="position"
      transition={springs.spatialDefault}
    >
      <SectionBlock
        section={b.section}
        items={b.items}
        title={
          b.moved ? t(`course.section.itemsOf.${b.part}`, { section: b.section.name }) : undefined
        }
        part={b.moved ? b.part : 'own'}
        level={level}
        ctx={ctx}
      />
    </m.div>
  )

  const page = (value: Choice) =>
    contents.mode !== 'parts' ? (
      <div className="flex flex-col">
        {contents.sections.map((section) => (
          <SectionBlock
            key={section.id}
            section={section}
            items={section.items}
            level="h2"
            ctx={ctx}
          />
        ))}
      </div>
    ) : value === 'all' ? (
      <div className="flex flex-col">
        {counts.map(({ part }) => (
          // Headings, not landmarks: a part and a section may share a name ("Exam"), #103.
          <section key={part} className="mt-2">
            <h2 id={`part-${part}`} className="m-0 mt-6 px-1 text-title-l">
              {t(`course.parts.${part}`)}
            </h2>
            {(blocks.get(part) ?? []).map((b) => block(b, 'h3'))}
          </section>
        ))}
      </div>
    ) : (
      <div className="flex flex-col">{(blocks.get(value) ?? []).map((b) => block(b, 'h2'))}</div>
    )

  // Later options come in from the right, earlier ones from the left (D's Pager rule).
  const direction = options.indexOf(current) >= options.indexOf(previous) ? 1 : -1
  const kinds = useMemo(() => {
    const found = new Set(
      contents.sections.flatMap((section) =>
        leavesOf(section.items).flatMap((item) => (item.kindChip ? [item.kindChip] : [])),
      ),
    )
    return (['course', 'lab', 'seminar', 'project', 'exam', 'other'] as CvPart[]).filter((k) =>
      found.has(k),
    )
  }, [contents])

  return (
    <div className="flex flex-col">
      {contents.mode === 'parts' && (
        <div className={sticky ? 'sticky top-16 z-10 -mx-4 bg-surface px-4 pt-1 pb-2' : 'pt-2'}>
          {wide ? (
            <Segmented
              label={t('course.parts.label')}
              value={current}
              onChange={pick}
              className="w-full overflow-x-auto"
              options={options.map((value) => ({
                value,
                label: <PartLabel value={value} count={countOf(counts, value)} />,
              }))}
            />
          ) : (
            <Chips
              label={t('course.parts.label')}
              options={options}
              value={current}
              onChange={pick}
              text={(value) => <PartLabel value={value} count={countOf(counts, value)} />}
            />
          )}
        </div>
      )}
      {contents.mode === 'weeks' && kinds.length > 0 && (
        <div className={sticky ? 'sticky top-16 z-10 -mx-4 bg-surface px-4 pt-1 pb-2' : 'pt-2'}>
          <Chips
            label={t('course.weeks.filter')}
            options={['all', ...kinds] as Choice[]}
            value={filter ?? 'all'}
            onChange={(value) => setFilter(value === 'all' ? null : value)}
            text={(value) =>
              value === 'all' ? t('course.weeks.everything') : t(`course.parts.${value}`)
            }
          />
        </div>
      )}
      {contents.mode !== 'plain' && (
        <div className="mt-2 px-1">
          <p className="m-0 text-body-m text-on-surface-variant">
            {contents.mode === 'parts' ? t('course.mode.parts') : t('course.mode.weeks')}{' '}
            {contents.mode === 'parts' && !readOnly && (
              <button
                type="button"
                className="cp-link font-medium text-primary underline-offset-2 hover:underline"
                aria-expanded={explaining}
                onClick={() => setExplaining((value) => !value)}
              >
                {t('course.wrongPlace')}
              </button>
            )}
          </p>
          <Reveal show={explaining}>
            <p className="m-0 mt-2 flex items-start gap-2 rounded-lg bg-surface-container px-3 py-2 text-body-m">
              <Icon name="help" size={18} className="mt-0.5 flex-none text-on-surface-variant" />
              {t('course.wrongPlaceBody')}
            </p>
          </Reveal>
        </div>
      )}

      <div className="relative overflow-x-clip">
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <m.div
            key={current}
            custom={direction}
            variants={{
              enter: (d: number) => ({ x: `${d * 40}%`, opacity: 0 }),
              shown: { x: 0, opacity: 1 },
              gone: (d: number) => ({ x: `${d * -40}%`, opacity: 0 }),
            }}
            initial="enter"
            animate="shown"
            exit="gone"
            transition={{ x: springs.spatialDefault, opacity: springs.effectsDefault }}
          >
            <LayoutGroup id={`part-${current}`}>{page(current)}</LayoutGroup>
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  )
})

function countOf(counts: { part: CvPart; count: number }[], value: Choice): number | null {
  return value === 'all' ? null : (counts.find((c) => c.part === value)?.count ?? 0)
}

/** "Lab 31", read "Lab, 31 items". */
function PartLabel({ value, count }: { value: Choice; count: number | null }) {
  const { t } = useTranslation()
  return (
    <span className="whitespace-nowrap">
      {count === null ? (
        t(`course.parts.${value}`)
      ) : (
        <>
          <span aria-hidden="true">
            {t(`course.parts.${value}`)}
            <span className="ml-1.5 text-on-surface-variant tabular-nums">{count}</span>
          </span>
          <VisuallyHidden>
            {`${t(`course.parts.${value}`)}, ${t('course.parts.items', { count })}`}
          </VisuallyHidden>
        </>
      )}
    </span>
  )
}

/** Filter chips in one row that scrolls sideways: a radio group (arrows move the choice). */
function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  text,
}: {
  label: string
  options: T[]
  value: T
  onChange: (value: T) => void
  text: (value: T) => ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const move = (step: number) => {
    const next = options[(options.indexOf(value) + step + options.length) % options.length]
    haptic('selection')
    onChange(next)
    ref.current?.querySelectorAll<HTMLButtonElement>('button')[options.indexOf(next)]?.focus()
  }
  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      className="-mx-1 flex [scrollbar-width:none] gap-2 overflow-x-auto px-1 py-1"
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault()
          move(1)
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault()
          move(-1)
        }
      }}
    >
      {options.map((option) => {
        const on = option === value
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className="cp-chip cp-chip--filter cp-state"
            onClick={() => {
              haptic('selection')
              onChange(option)
            }}
          >
            {on && <Icon name="check" size={18} />}
            {text(option)}
          </button>
        )
      })}
    </div>
  )
}
