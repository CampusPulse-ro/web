import { m } from 'motion/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HtmlContent } from '../activities/assign/Intro'
import type { CvItem, CvPart, CvSection } from '../api/useCvCourses'
import { Icon } from '../components/Icon'
import { MenuButton, type MenuEntry } from '../components/Menu'
import { Reveal } from '../components/Reveal'
import { springs } from '../design/motion'
import { leavesOf, RETAG_PARTS } from './model'
import type { CvDue } from './due'
import { ItemRow } from './ItemRow'

/** What every section of a course page needs from the page. */
export interface SectionContext {
  courseId: number
  /** An item's open entry on the timeline, by course module id. */
  dueOf: (cmid: number) => CvDue | null
  now: number
  readOnly: boolean
  /** Subsections open on this device. */
  isOpen: (sectionId: number) => boolean
  toggle: (sectionId: number) => void
  /** Says which part a section is (mode `parts`, or any mode: the API may switch to parts). */
  retag: ((section: CvSection, part: CvPart) => void) | null
  /** Sections whose heading says "This week". */
  thisWeek: (section: CvSection) => boolean
  /** A filter that leaves only items with this kind chip (mode `weeks`). */
  filter: CvPart | null
}

/**
 * A section of a course page: its heading (with "New", "This week" and the menu that says which
 * part it is), its summary (two lines, then More), and its items: labels as inline text, the
 * rest as rows, subsections nested as disclosures. `title` replaces the section's name (a part's
 * share of another section: "Course 1, lab items").
 */
export function SectionBlock({
  section,
  items,
  title,
  part = 'own',
  level,
  ctx,
}: {
  section: CvSection
  items: CvItem[]
  title?: string
  /** Which of its parts this block shows, when the section's items are split between parts. */
  part?: string
  level: 'h2' | 'h3'
  ctx: SectionContext
}) {
  const { t } = useTranslation()
  const Heading = level
  const shown = ctx.filter ? items.filter((item) => matches(item, ctx.filter)) : items
  const entries: MenuEntry[] | null =
    ctx.retag && !ctx.readOnly && section.number > 0 && title === undefined
      ? [
          ...(section.retagged ? [{ heading: t('course.section.movedByYou') }] : []),
          { heading: t('course.section.isA') },
          ...RETAG_PARTS.map((part) => ({
            label: t(`course.parts.${part}`),
            checked: section.part === part,
            onSelect: () => ctx.retag?.(section, part),
          })),
        ]
      : null
  const isNew = items.some((item) => item.isNew || leavesOf([item]).some((leaf) => leaf.isNew))

  if (ctx.filter && shown.length === 0)
    return (
      <p className="m-0 mt-4 px-1 text-body-m text-on-surface-variant">
        {t('course.weeks.nothingFor', {
          section: section.name,
          kind: t(`course.parts.${ctx.filter}`),
        })}
      </p>
    )

  return (
    <section>
      <div className="flex items-center gap-2">
        <Heading
          id={`section-${section.id}-${part}`}
          tabIndex={-1}
          className="cp-section-title min-w-0 flex-1 outline-none"
        >
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span>{title ?? section.name}</span>
            {ctx.thisWeek(section) && (
              <span className="cp-chip cp-chip--small bg-secondary-container text-on-secondary-container">
                {t('course.thisWeek')}
              </span>
            )}
            {isNew && <NewMark />}
          </span>
        </Heading>
        {entries && (
          <MenuButton
            label={t('course.section.menu', { section: section.name })}
            entries={entries}
            className="-mr-2 size-10 flex-none"
          />
        )}
      </div>
      {section.summaryHtml && title === undefined && (
        <div className="-mt-1 mb-2 px-1">
          <HtmlContent
            html={section.summaryHtml}
            lines={2}
            className="text-body-m text-on-surface-variant"
          />
        </div>
      )}
      {shown.length > 0 && <Items items={shown} ctx={ctx} />}
    </section>
  )
}

/** Whether an item (or anything in a subsection) carries this kind chip. */
function matches(item: CvItem, filter: CvPart | null): boolean {
  if (!filter) return true
  if (item.subsection) return item.subsection.items.some((inner) => matches(inner, filter))
  return item.kindChip === filter
}

/** "● New", with the words read out. */
export function NewMark() {
  const { t } = useTranslation()
  return (
    <span className="flex items-center gap-1.5 text-label-m font-medium text-primary">
      <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
      {t('course.new')}
    </span>
  )
}

/**
 * Items in the teacher's order: rows in grouped lists, broken by labels (plain content in
 * reading order, not list items), subsections as disclosure rows.
 */
function Items({ items, ctx }: { items: CvItem[]; ctx: SectionContext }) {
  const runs: ({ label: CvItem } | { rows: CvItem[] })[] = []
  for (const item of items) {
    if (item.modName === 'label' && item.html) runs.push({ label: item })
    else {
      const last = runs.at(-1)
      if (last && 'rows' in last) last.rows.push(item)
      else runs.push({ rows: [item] })
    }
  }
  return (
    <div className="flex flex-col gap-2">
      {runs.map((run) =>
        'label' in run ? (
          <div
            key={run.label.cmid}
            id={`item-${run.label.cmid}`}
            className="px-1 py-1 outline-offset-2"
            tabIndex={-1}
          >
            {run.label.isNew && <NewMark />}
            <HtmlContent html={run.label.html ?? ''} lines={4} className="text-body-l" />
          </div>
        ) : (
          <ul key={run.rows[0].cmid} className="cp-list">
            {run.rows.map((item) =>
              item.subsection ? (
                <Subsection key={item.cmid} item={item} ctx={ctx} />
              ) : (
                <li key={item.cmid}>
                  <ItemRow
                    item={item}
                    courseId={ctx.courseId}
                    due={ctx.dueOf(item.cmid)}
                    now={ctx.now}
                    readOnly={ctx.readOnly}
                  />
                </li>
              ),
            )}
          </ul>
        ),
      )}
    </div>
  )
}

/** A Moodle 5 subsection at its place: a row that opens to its items, indented. */
function Subsection({ item, ctx }: { item: CvItem; ctx: SectionContext }) {
  const { t } = useTranslation()
  const section = item.subsection
  if (!section) return null
  const open = ctx.isOpen(section.id)
  const inner = ctx.filter
    ? section.items.filter((child) => matches(child, ctx.filter))
    : section.items
  const isNew = leavesOf(section.items).some((leaf) => leaf.isNew)
  return (
    <li>
      <button
        type="button"
        id={`item-${item.cmid}`}
        className="cp-item cp-state w-full text-left"
        aria-expanded={open}
        aria-controls={`subsection-${section.id}`}
        onClick={() => ctx.toggle(section.id)}
      >
        <m.span
          className="cp-item-lead"
          initial={false}
          animate={{ rotate: open ? 90 : 0 }}
          transition={springs.spatialFast}
        >
          <Icon name="chevronRight" />
        </m.span>
        <span className="cp-item-body">
          <span className="text-body-l">{section.name}</span>
          <span className="text-body-m text-on-surface-variant">
            {t('course.item.subsection', { count: leavesOf(section.items).length })}
          </span>
        </span>
        {isNew && (
          <span className="cp-item-trail">
            <NewMark />
          </span>
        )}
      </button>
      <div id={`subsection-${section.id}`}>
        <Reveal fold show={open}>
          <div className="bg-surface-container-low py-2 pr-2 pl-6">
            {section.summaryHtml && (
              <div className="mb-2 px-1">
                <HtmlContent
                  html={section.summaryHtml}
                  lines={2}
                  className="text-body-m text-on-surface-variant"
                />
              </div>
            )}
            {inner.length > 0 ? <Items items={inner} ctx={ctx} /> : <SubsectionEmpty />}
          </div>
        </Reveal>
      </div>
    </li>
  )
}

function SubsectionEmpty(): ReactNode {
  const { t } = useTranslation()
  return <p className="m-0 px-1 text-body-m text-on-surface-variant">{t('course.empty')}</p>
}
