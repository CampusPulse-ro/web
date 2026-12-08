import type { IconName } from '../components/Icon'
import { extensionOf } from '../activities/assign/files'
import type { CvContents, CvItem, CvPart, CvSection } from '../api/useCvCourses'
import { daysFrom } from '../timetable/dates'
import { PART_ORDER } from './format'

/** The parts a student can say a section is (Course information is section 0's alone). */
export const RETAG_PARTS: CvPart[] = ['course', 'lab', 'seminar', 'project', 'exam', 'other']

/** A course's page. */
export const coursePath = (id: number) => `/courses/${id}`

/** What a file is, for its icon and its word on a row ("PDF, 2.2 MB"). */
export type FileType =
  | 'pdf'
  | 'slides'
  | 'sheet'
  | 'doc'
  | 'image'
  | 'video'
  | 'audio'
  | 'code'
  | 'text'
  | 'archive'
  | 'web'
  | 'file'

const BY_EXTENSION: Record<string, FileType> = {
  pdf: 'pdf',
  ppt: 'slides',
  pptx: 'slides',
  odp: 'slides',
  key: 'slides',
  xls: 'sheet',
  xlsx: 'sheet',
  ods: 'sheet',
  csv: 'sheet',
  doc: 'doc',
  docx: 'doc',
  odt: 'doc',
  rtf: 'doc',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  mkv: 'video',
  avi: 'video',
  mp3: 'audio',
  ogg: 'audio',
  wav: 'audio',
  m4a: 'audio',
  flac: 'audio',
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  tgz: 'archive',
  html: 'web',
  htm: 'web',
  txt: 'text',
  md: 'text',
  log: 'text',
}
const CODE = new Set(
  'c h cc cpp hpp cs java kt py rb go rs js jsx ts tsx json xml css scss sql sh bash ps1 bat yml yaml toml ini tex m r swift php vhd vhdl v sv asm s ipynb'.split(
    ' ',
  ),
)

/** A file's type by its extension (Moodle's MIME types are unreliable), then by its MIME type. */
export function fileTypeOf(name: string, mime?: string | null): FileType {
  const ext = extensionOf(name).slice(1)
  if (BY_EXTENSION[ext]) return BY_EXTENSION[ext]
  if (CODE.has(ext)) return 'code'
  if (mime?.startsWith('image/')) return 'image'
  if (mime?.startsWith('video/')) return 'video'
  if (mime?.startsWith('audio/')) return 'audio'
  if (mime?.startsWith('text/')) return 'text'
  return 'file'
}

export const FILE_TYPE_ICON: Record<FileType, IconName> = {
  pdf: 'pictureAsPdf',
  slides: 'slideshow',
  sheet: 'tableChart',
  doc: 'description',
  image: 'image',
  video: 'videoFile',
  audio: 'audioFile',
  code: 'code',
  text: 'description',
  archive: 'folderZip',
  web: 'article',
  file: 'draft',
}

/** Every item that is not a subsection, nested ones included. */
export function leavesOf(items: CvItem[]): CvItem[] {
  return items.flatMap((item) => (item.subsection ? leavesOf(item.subsection.items) : [item]))
}

/** Items per part (mode `parts`), in the page's order, counted as the API counts them. */
export function partCounts(contents: CvContents): { part: CvPart; count: number }[] {
  const counts = new Map<CvPart, number>()
  for (const section of contents.sections)
    for (const item of leavesOf(section.items)) {
      const part = item.part ?? 'other'
      counts.set(part, (counts.get(part) ?? 0) + 1)
    }
  return PART_ORDER.filter((part) => counts.has(part)).map((part) => ({
    part,
    count: counts.get(part) ?? 0,
  }))
}

/**
 * One section's share of a part (mode `parts`): the section's own items in its own part, and in
 * another part the items whose names moved them there (`moved`: headed "{section}, lab items").
 */
export interface Block {
  section: CvSection
  part: CvPart
  items: CvItem[]
  moved: boolean
}

/** The blocks of each part, sections in the teacher's order. */
export function blocksByPart(contents: CvContents): Map<CvPart, Block[]> {
  const byPart = new Map<CvPart, Block[]>()
  const add = (block: Block) => byPart.set(block.part, [...(byPart.get(block.part) ?? []), block])
  for (const section of contents.sections) {
    const own = section.part ?? 'other'
    const parts = new Map<CvPart, CvItem[]>()
    for (const item of section.items) {
      const part = item.part ?? own
      parts.set(part, [...(parts.get(part) ?? []), item])
    }
    // A section with only a summary still shows, in its own part.
    if (section.items.length === 0) add({ section, part: own, items: [], moved: false })
    for (const part of PART_ORDER) {
      const items = parts.get(part)
      if (items) add({ section, part, items, moved: part !== own })
    }
  }
  return byPart
}

/** The week a section's name says ("Week 3", "Săptămâna 3", "S3"), or null. */
export function weekOfName(name: string): number | null {
  const match = /\b(?:week|w|s[aă]pt(?:[aă]m[aâ]na)?|s)\.?\s*(\d{1,2})\b/i.exec(name)
  return match ? Number(match[1]) : null
}

/** Month names and their short forms, English and Romanian (with or without diacritics). */
const MONTHS: [number, string[]][] = [
  [1, ['january', 'jan', 'ianuarie', 'ian']],
  [2, ['february', 'feb', 'februarie', 'febr']],
  [3, ['march', 'mar', 'martie', 'mart']],
  [4, ['april', 'apr', 'aprilie']],
  [5, ['may', 'mai']],
  [6, ['june', 'jun', 'iunie', 'iun']],
  [7, ['july', 'jul', 'iulie', 'iul']],
  [8, ['august', 'aug']],
  [9, ['september', 'sep', 'sept', 'septembrie']],
  [10, ['october', 'oct', 'octombrie']],
  [11, ['november', 'nov', 'noiembrie', 'noi']],
  [12, ['december', 'dec', 'decembrie']],
]
const MONTH_OF = new Map(MONTHS.flatMap(([month, names]) => names.map((name) => [name, month])))

/** A month's number from its name ("martie", "Mar."), or null. */
function monthOf(word: string): number | null {
  const plain = word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\.$/, '')
  return MONTH_OF.get(plain) ?? null
}

/** A day of a month, its year when the name gives one. */
interface DayOfYear {
  day: number
  month: number
  year: number | null
}

const DASH = '\\s*[-–—]\\s*'
const WORD = '([\\p{L}]+\\.?)'
const YEAR = '(?:[\\s,.]+(\\d{4}))?'
/** "01.03-07.03", "01.03.2027 - 07.03.2027" */
const NUMERIC = new RegExp(
  `(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{2,4}))?${DASH}(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{2,4}))?`,
  'u',
)
/** "1 martie - 7 martie", "29 Dec - 4 Jan 2027" */
const DAY_MONTH = new RegExp(
  `(\\d{1,2})\\s+${WORD}${YEAR}${DASH}(\\d{1,2})\\s+${WORD}${YEAR}`,
  'iu',
)
/** "1-7 March", "1 - 7 martie 2027" */
const DAYS_MONTH = new RegExp(`(\\d{1,2})${DASH}(\\d{1,2})\\s+${WORD}${YEAR}`, 'iu')
/** "March 1 - March 7", "March 1-7" */
const MONTH_DAY = new RegExp(`${WORD}\\s+(\\d{1,2})${DASH}(?:${WORD}\\s+)?(\\d{1,2})\\b`, 'iu')

const fullYear = (text: string | undefined) =>
  text ? (text.length === 2 ? 2000 + Number(text) : Number(text)) : null

/** The dates a section's name spans ("1 martie - 7 martie", "1-7 March", "01.03-07.03"), or null. */
export function rangeOfName(name: string): { from: DayOfYear; to: DayOfYear } | null {
  const valid = (d: DayOfYear) => d.day >= 1 && d.day <= 31 && d.month >= 1 && d.month <= 12
  const make = (
    fromDay: string,
    fromMonth: number | null,
    fromYear: number | null,
    toDay: string,
    toMonth: number | null,
    toYear: number | null,
  ) => {
    if (fromMonth === null || toMonth === null) return null
    const from = { day: Number(fromDay), month: fromMonth, year: fromYear }
    const to = { day: Number(toDay), month: toMonth, year: toYear }
    return valid(from) && valid(to) ? { from, to } : null
  }
  const tries = [
    () => {
      const m = NUMERIC.exec(name)
      return m && make(m[1], Number(m[2]), fullYear(m[3]), m[4], Number(m[5]), fullYear(m[6]))
    },
    () => {
      const m = DAY_MONTH.exec(name)
      return m && make(m[1], monthOf(m[2]), fullYear(m[3]), m[4], monthOf(m[5]), fullYear(m[6]))
    },
    () => {
      const m = DAYS_MONTH.exec(name)
      const month = m ? monthOf(m[3]) : null
      return m && make(m[1], month, fullYear(m[4]), m[2], month, fullYear(m[4]))
    },
    () => {
      const m = MONTH_DAY.exec(name)
      return m && make(m[2], monthOf(m[1]), null, m[4], monthOf(m[3] ?? m[1]), null)
    },
  ]
  for (const attempt of tries) {
    const range = attempt()
    if (range) return range
  }
  return null
}

const iso = (year: number, d: DayOfYear) =>
  `${year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`

/**
 * Whether a section named after a week is this week (`courses-ux/02` §2.7 mode B): its week
 * number is the timetable's week, or the dates it names overlap this Monday to Sunday (the year,
 * when it isn't written, is the one that puts the dates nearest today; a range may cross into
 * January).
 */
export function isThisWeekName(
  name: string,
  { week, monday, sunday }: { week: number | null; monday: string; sunday: string },
): boolean {
  if (week !== null && weekOfName(name) === week) return true
  const range = rangeOfName(name)
  if (!range) return false
  const { from, to } = range
  // Month and day as one number, to tell a range that crosses into January.
  const md = (d: DayOfYear) => d.month * 100 + d.day
  const wraps = md(to) < md(from)
  const year = Number(monday.slice(0, 4))
  const years: [number, number][] =
    from.year !== null
      ? [[from.year, to.year ?? (wraps ? from.year + 1 : from.year)]]
      : to.year !== null
        ? [[wraps ? to.year - 1 : to.year, to.year]]
        : [year - 1, year, year + 1].map((y) => [y, wraps ? y + 1 : y])
  for (const [fromYear, toYear] of years) {
    const start = iso(fromYear, from)
    const end = iso(toYear, to)
    // A week's name spans at most two weeks; a longer span isn't a week.
    if (end < start || daysFrom(start, end) > 13) continue
    if (start <= sunday && end >= monday) return true
  }
  return false
}

/** A link's service in words ("YouTube"), or its domain. */
export function linkPlace(link: { domain: string; service: string | null }): string {
  switch (link.service) {
    case 'youtube':
      return 'YouTube'
    // UPT's own (uptro.sharepoint.com, uptro-my…): said so, as it's the UPT sign-in that opens them.
    case 'sharepoint':
      return /(^|\.)upt/i.test(link.domain) ? 'UPT SharePoint' : 'SharePoint'
    case 'onedrive':
      return /(^|\.)upt/i.test(link.domain) ? 'UPT OneDrive' : 'OneDrive'
    case 'teams':
      return 'Microsoft Teams'
    case 'google':
      return 'Google Drive'
    case 'dropbox':
      return 'Dropbox'
    case 'zoom':
      return 'Zoom'
    default:
      return link.domain
  }
}

/** Every section of the page, subsections included, by id. */
export function allSections(contents: CvContents): CvSection[] {
  const out: CvSection[] = []
  const visit = (section: CvSection) => {
    out.push(section)
    for (const item of section.items) if (item.subsection) visit(item.subsection)
  }
  contents.sections.forEach(visit)
  return out
}

/** The subsections (by section id) that hold an item, outermost first. */
export function subsectionsHolding(contents: CvContents, cmid: number): number[] {
  const path: number[] = []
  const visit = (items: CvItem[], trail: number[]): boolean => {
    for (const item of items) {
      if (item.cmid === cmid) {
        path.push(...trail)
        return true
      }
      if (item.subsection && visit(item.subsection.items, [...trail, item.subsection.id]))
        return true
    }
    return false
  }
  for (const section of contents.sections) if (visit(section.items, [])) break
  return path
}
