import type { IconName } from '../../components/Icon'

/** What a file is, for its icon and for which conversions fit it (by extension: Moodle's own MIME
 * types are unreliable, `.py` comes as `document/unknown`). */
export type FileKind = 'pdf' | 'image' | 'text' | 'office' | 'sheet' | 'archive' | 'other'

const TEXT = new Set(
  'txt md markdown c h cc cpp hpp cs java kt py rb go rs js jsx ts tsx json csv tsv xml html htm css scss sql sh bash ps1 bat yml yaml toml ini log tex m r swift php vhd vhdl v sv asm s'.split(
    ' ',
  ),
)
const IMAGE = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'])
const OFFICE = new Set(['doc', 'docx', 'odt', 'rtf', 'ppt', 'pptx', 'odp'])
const SHEET = new Set(['xls', 'xlsx', 'ods'])
const ARCHIVE = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz'])

/** `.pdf` from `Report.PDF`; '' without an extension. */
export function extensionOf(name: string): string {
  const at = name.lastIndexOf('.')
  return at > 0 && at < name.length - 1 ? `.${name.slice(at + 1).toLowerCase()}` : ''
}

export function kindOfFile(name: string): FileKind {
  const ext = extensionOf(name).slice(1)
  if (ext === 'pdf') return 'pdf'
  if (IMAGE.has(ext)) return 'image'
  if (TEXT.has(ext)) return 'text'
  if (OFFICE.has(ext)) return 'office'
  if (SHEET.has(ext)) return 'sheet'
  if (ARCHIVE.has(ext)) return 'archive'
  return 'other'
}

export const FILE_ICON: Record<FileKind, IconName> = {
  pdf: 'description',
  image: 'image',
  text: 'description',
  office: 'description',
  sheet: 'description',
  archive: 'folderZip',
  other: 'draft',
}

/** The name without its extension (`report.final` from `report.final.docx`). */
export function baseName(name: string): string {
  const ext = extensionOf(name)
  return ext ? name.slice(0, -ext.length) : name
}
