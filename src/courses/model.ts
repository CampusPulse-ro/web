import type { IconName } from '../components/Icon'
import { extensionOf } from '../activities/assign/files'
import type { CvContents, CvItem, CvPart, CvSection } from '../api/useCvCourses'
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

/** A link's service in words ("YouTube"), or its domain. */
export function linkPlace(link: { domain: string; service: string | null }): string {
  switch (link.service) {
    case 'youtube':
      return 'YouTube'
    case 'sharepoint':
      return 'SharePoint'
    case 'onedrive':
      return 'OneDrive'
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
