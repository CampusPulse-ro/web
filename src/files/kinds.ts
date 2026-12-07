import { extensionOf } from '../activities/assign/files'

/** Which viewer shows a file (`courses-ux/04` §4.1). */
export type ViewerKind =
  | 'pdf'
  | 'image'
  | 'video'
  | 'audio'
  | 'text'
  | 'markdown'
  | 'html'
  | 'csv'
  | 'sheet'
  | 'docx'
  | 'office'
  | 'archive'
  | 'other'

const BY_EXTENSION: Record<string, ViewerKind> = {
  pdf: 'pdf',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  avif: 'image',
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  m4v: 'video',
  mp3: 'audio',
  ogg: 'audio',
  oga: 'audio',
  m4a: 'audio',
  wav: 'audio',
  flac: 'audio',
  opus: 'audio',
  md: 'markdown',
  markdown: 'markdown',
  html: 'html',
  htm: 'html',
  csv: 'csv',
  tsv: 'csv',
  xlsx: 'sheet',
  ods: 'sheet',
  docx: 'docx',
  doc: 'office',
  odt: 'office',
  rtf: 'office',
  ppt: 'office',
  pptx: 'office',
  odp: 'office',
  xls: 'office',
  zip: 'archive',
}

const TEXT = new Set(
  'txt log c h cc cpp hpp cxx cs java kt kts py rb go rs js mjs cjs jsx ts tsx json xml css scss sass less sql sh bash zsh ps1 bat cmd yml yaml toml ini cfg conf tex m r swift php vhd vhdl v sv svh asm s ned gradle properties makefile mk cmake dockerfile gitignore env pl lua dart scala hs erl ex exs clj fs vb ipynb'.split(
    ' ',
  ),
)

/** By the extension first (Moodle's MIME types are unreliable: `document/unknown`), then the type. */
export function viewerOf(name: string, mime?: string | null): ViewerKind {
  const ext = extensionOf(name).slice(1)
  const base = name.split('/').pop()?.toLowerCase() ?? ''
  if (BY_EXTENSION[ext]) return BY_EXTENSION[ext]
  if (TEXT.has(ext) || base === 'makefile' || base === 'dockerfile' || base === 'readme')
    return 'text'
  if (mime?.startsWith('image/')) return 'image'
  if (mime?.startsWith('video/')) return 'video'
  if (mime?.startsWith('audio/')) return 'audio'
  if (mime === 'application/pdf') return 'pdf'
  if (mime?.startsWith('text/')) return 'text'
  return 'other'
}

/** Viewers that read a file as it streams (ranges) rather than all of it first. */
export const STREAMED: ReadonlySet<ViewerKind> = new Set(['pdf', 'video', 'audio'])
