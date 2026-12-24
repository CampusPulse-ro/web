import { memo, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KIND_ICON, kindOf, materialKinds } from '../activities/kinds'
import { cmRef } from '../activities/refs'
import type { CvItem } from '../api/useCvCourses'
import { Banner } from '../components/Banner'
import { Icon, type IconName } from '../components/Icon'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { useBytes } from '../i18n/bytes'
import { useDueLabel, useRelativeDue } from '../i18n/due'
import { useDeviceFile } from '../files/device'
import { SaveButton } from '../files/SaveButton'
import { useOpenPanel } from '../workspace/context'
import { FILE_TYPE_ICON, fileTypeOf, linkPlace } from './model'
import type { CvDue } from './due'
import { webAddress } from '../addresses'

/** Kinds CampusPulse shows itself; the rest opens on Campus Virtual (`courses-ux/03` §3.11). */
const SHOWN = new Set([
  'assign',
  'resource',
  'folder',
  'page',
  'url',
  'forum',
  'choice',
  'choicegroup',
  'quiz',
  'questionnaire',
  'attendance',
  'feedback',
  'data',
])

const MICROSOFT_NOTE_KEY = 'campuspulse.links.microsoftNote'

/** Whether the SharePoint note was shown already on this device; marks it shown. */
function microsoftNoteSeen(): boolean {
  try {
    if (localStorage.getItem(MICROSOFT_NOTE_KEY)) return true
    localStorage.setItem(MICROSOFT_NOTE_KEY, '1')
  } catch {
    // Storage blocked: shown each time, which is still right.
  }
  return false
}

/** The date an activity is due or closes by, from the dates Campus Virtual shows with it. */
function dueDateOf(item: CvItem): number | null {
  const date =
    item.dates.find((d) => d.kind === 'duedate') ??
    item.dates.find((d) => d.kind === 'timeclose') ??
    item.dates.find((d) => d.kind === 'cutoffdate')
  return date ? Date.parse(date.at) : null
}

/**
 * One row of a course's contents (`courses-ux/02` §2.8), by kind: a file with its type and size, a
 * folder, a page, a link with where it goes, an assignment, quiz or forum with what's due, a
 * restricted item with its reason. New items carry a dot; done ones a tick; items moved here by
 * their names say where they are on Campus Virtual. A row opens its activity in a panel (a link
 * leaves for its site); in history mode (`readOnly`) nothing opens.
 */
export const ItemRow = memo(function ItemRow({
  item,
  courseId,
  due,
  now,
  readOnly = false,
}: {
  item: CvItem
  courseId?: number
  /** Its open entry on the timeline, if it has one. */
  due: CvDue | null
  now: number
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  // The stable `open`, not the workspace: a panel opening doesn't render every row again (#191).
  const openPanel = useOpenPanel()
  const bytes = useBytes()
  const dueLabel = useDueLabel()
  const relative = useRelativeDue()
  const reasonId = useId()
  // UPT SharePoint/OneDrive's first link: how it opens, once (`courses-ux/04` §4.4).
  const [note, setNote] = useState(false)
  const kind = kindOf(item.modName)
  const file = item.files[0]

  let icon: IconName = KIND_ICON[kind]
  let supporting: string
  if (item.modName === 'resource' && file) {
    const type = fileTypeOf(file.name, file.mimeType)
    icon = FILE_TYPE_ICON[type]
    supporting = [t(`course.fileType.${type}`), file.size ? bytes(file.size) : null]
      .filter(Boolean)
      .join(', ')
  } else if (item.modName === 'folder') {
    const size = item.files.reduce((sum, f) => sum + (f.size ?? 0), 0)
    supporting = [t('course.item.folder', { count: item.files.length }), size ? bytes(size) : null]
      .filter(Boolean)
      .join(', ')
  } else if (item.modName === 'url' && item.link) {
    if (item.link.service === 'youtube') icon = 'smartDisplay'
    supporting = linkPlace(item.link)
  } else if (materialKinds.has(kind)) {
    supporting = t(`activity.kind.${kind}`)
  } else {
    const at = due?.dueAt ?? dueDateOf(item)
    const word = t(`activity.kind.${kind}`)
    supporting = !SHOWN.has(item.modName)
      ? t('course.item.opensOnCv', { kind: word })
      : at !== null
        ? t('course.item.kindDue', { kind: word, when: dueLabel(at, now) })
        : word
  }
  if (readOnly)
    // What was kept: a file's bytes never were, and nothing opens on Campus Virtual any more.
    supporting =
      item.modName === 'resource' || item.modName === 'folder'
        ? `${supporting}. ${t('course.item.notOnDevice')}`
        : t(`activity.kind.${kind}`)
  if (item.movedFrom)
    supporting = `${supporting}. ${t('course.item.inSection', { section: item.movedFrom })}`

  const device = useDeviceFile(file?.fileId ?? '')
  const saved = item.modName === 'resource' && device?.saved === true
  const late = due !== null && due.dueAt < now
  const leaves = item.modName === 'url' && item.link && item.link.service !== 'youtube'
  const trailing = due ? (
    <span className={`text-label-l font-bold tabular-nums ${late ? 'text-error' : 'text-primary'}`}>
      <VisuallyHidden>{late ? `${t('cvRow.overdue')}: ` : ''}</VisuallyHidden>
      {relative(due.dueAt, now)}
    </span>
  ) : saved ? (
    <span className="flex items-center gap-1 text-label-m text-on-surface-variant">
      <Icon name="cloudDone" size={18} />
      {t('file.saved')}
    </span>
  ) : item.done ? (
    <span className="flex items-center gap-1 text-label-m text-on-surface-variant">
      <Icon name="check" size={18} />
      {t('course.item.done')}
    </span>
  ) : !readOnly && (leaves || !SHOWN.has(item.modName)) ? (
    <Icon name="openInNew" size={18} className="text-on-surface-variant" />
  ) : null

  const content = (
    <>
      <span className="cp-item-lead">
        <Icon name={item.available ? icon : 'lock'} />
      </span>
      <span className="cp-item-body">
        <span className="flex min-w-0 items-center gap-2 text-body-l">
          {item.isNew && (
            <>
              <span aria-hidden="true" className="size-2 flex-none rounded-full bg-primary" />
              <VisuallyHidden>{`${t('course.new')}: `}</VisuallyHidden>
            </>
          )}
          <span className="line-clamp-2">{item.name}</span>
        </span>
        <span
          id={item.available ? undefined : reasonId}
          className="text-body-m text-on-surface-variant"
        >
          {item.available ? supporting : (item.restriction ?? t('course.item.restricted'))}
        </span>
      </span>
      {trailing && <span className="cp-item-trail">{trailing}</span>}
    </>
  )

  const classes = 'cp-item cp-item--three w-full text-left'
  if (!item.available)
    return (
      // Restricted: not openable, but reachable, its reason read as its description.
      <div
        id={`item-${item.cmid}`}
        tabIndex={0}
        aria-describedby={reasonId}
        className={`${classes} cp-item--past text-on-surface-variant outline-offset-[-2px]`}
      >
        {content}
      </div>
    )
  if (readOnly) return <div className={classes}>{content}</div>
  if (leaves && item.link) {
    const microsoft = item.link.service === 'sharepoint' || item.link.service === 'onedrive'
    return (
      <>
        <a
          id={`item-${item.cmid}`}
          href={webAddress(item.link.url)}
          target="_blank"
          rel="noopener noreferrer"
          className={`${classes} cp-state`}
          onClick={() => {
            if (microsoft && !microsoftNoteSeen()) setNote(true)
          }}
        >
          {content}
          <VisuallyHidden>{` ${t('activity.newTab')}`}</VisuallyHidden>
        </a>
        {note && (
          <Banner
            tone="info"
            icon="openInNew"
            role="status"
            className="mt-1"
            dismissLabel={t('common.dismiss')}
            onDismiss={() => setNote(false)}
          >
            {t('course.item.microsoftNote')}
          </Banner>
        )}
      </>
    )
  }
  const ref = cmRef(item.cmid)
  const row = (
    <button
      type="button"
      id={`item-${item.cmid}`}
      data-panel-origin={ref}
      className={`${classes} cp-state`}
      onClick={(event) => openPanel(ref, event.currentTarget)}
    >
      {content}
    </button>
  )
  if (item.modName !== 'resource' || !file) return row
  // A file row's Save for offline, on hover or focus (`courses-ux/02` §2.8): one click, no panel.
  return (
    <div className="cp-row-save relative">
      {row}
      <span className="cp-row-save-action absolute top-1/2 right-2 -translate-y-1/2">
        <SaveButton info={{ ...file, courseId, cmid: item.cmid, cvUrl: item.cvUrl }} />
      </span>
    </div>
  )
})
