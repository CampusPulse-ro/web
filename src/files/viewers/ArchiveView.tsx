import { m } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/IconButton'
import { Reveal } from '../../components/Reveal'
import { Skeleton } from '../../components/Skeleton'
import { FILE_TYPE_ICON, fileTypeOf } from '../../courses/model'
import { springs } from '../../design/motion'
import { useBytes } from '../../i18n/bytes'
import { FileBody } from '../FileBody'
import { saveBlob } from '../links'
import { viewerOf } from '../kinds'
import {
  blobSource,
  listZip,
  readEntry,
  urlSource,
  ZipError,
  type RangeSource,
  type ZipEntry,
} from './zip'

interface Folder {
  name: string
  path: string
  folders: Folder[]
  files: ZipEntry[]
}

/** The listing as a tree of folders, each sorted: folders first, then files, by name. */
function treeOf(entries: ZipEntry[]): Folder {
  const root: Folder = { name: '', path: '', folders: [], files: [] }
  const folderAt = (parts: string[]) => {
    let folder = root
    for (const part of parts) {
      let next = folder.folders.find((f) => f.name === part)
      if (!next) {
        next = { name: part, path: `${folder.path}${part}/`, folders: [], files: [] }
        folder.folders.push(next)
      }
      folder = next
    }
    return folder
  }
  for (const entry of entries) {
    // macOS's resource forks are noise.
    if (entry.path.startsWith('__MACOSX/')) continue
    const parts = entry.path.split('/').filter(Boolean)
    if (entry.directory) folderAt(parts)
    else folderAt(parts.slice(0, -1)).files.push(entry)
  }
  const sort = (folder: Folder) => {
    folder.folders.sort((a, b) => a.name.localeCompare(b.name))
    folder.files.sort((a, b) => a.path.localeCompare(b.path))
    folder.folders.forEach(sort)
  }
  sort(root)
  return root
}

const countFiles = (folder: Folder): number =>
  folder.files.length + folder.folders.reduce((sum, f) => sum + countFiles(f), 0)

/**
 * A zip's contents (`courses-ux/04` §4.1): the listing read from its central directory (by ranges
 * when it isn't on the device), folders that open, and an entry opened in the viewer right here,
 * with Download this file.
 */
export function ArchiveView({
  blob,
  link,
  name,
}: {
  blob: Blob | null
  link: ((fresh: boolean) => Promise<string>) | null
  name: string
}) {
  const { t } = useTranslation()
  const [source, setSource] = useState<RangeSource | null>(null)
  const [entries, setEntries] = useState<ZipEntry[] | null>(null)
  const [problem, setProblem] = useState<ZipError['reason'] | 'failed' | null>(null)
  const [open, setOpen] = useState<ZipEntry | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next = blob ? blobSource(blob) : link ? await urlSource(link) : null
      if (!next) return
      const list = await listZip(next)
      if (cancelled) return
      setSource(next)
      setEntries(list)
    })().catch((error: unknown) => {
      if (!cancelled) setProblem(error instanceof ZipError ? error.reason : 'failed')
    })
    return () => {
      cancelled = true
    }
  }, [blob, link])

  const tree = useMemo(() => (entries ? treeOf(entries) : null), [entries])

  if (problem)
    return (
      <p className="m-0 p-6 text-body-l">
        {problem === 'tooBig'
          ? t('file.zipTooBig')
          : problem === 'notZip'
            ? t('file.unreadable')
            : t('file.zipUnsupported')}
      </p>
    )
  if (!tree || !source)
    return (
      <div role="status" aria-label={t('file.loading')} className="flex flex-col gap-1 p-4">
        <Skeleton className="h-10 rounded-md" />
        <Skeleton className="h-10 rounded-md" />
        <Skeleton className="h-10 rounded-md" />
      </div>
    )
  if (open)
    return <Entry source={source} entry={open} zipName={name} onBack={() => setOpen(null)} />
  return (
    <div className="h-full overflow-auto p-2">
      <p className="m-0 px-2 pt-1 pb-2 text-label-m text-on-surface-variant">
        {t('file.zipFiles', { count: countFiles(tree) })}
      </p>
      <FolderList folder={tree} depth={0} onOpen={setOpen} />
    </div>
  )
}

function FolderList({
  folder,
  depth,
  onOpen,
}: {
  folder: Folder
  depth: number
  onOpen: (entry: ZipEntry) => void
}) {
  const bytes = useBytes()
  const { t } = useTranslation()
  return (
    <ul className="m-0 list-none p-0" style={{ paddingLeft: depth ? 16 : 0 }}>
      {folder.folders.map((child) => (
        <SubFolder key={child.path} folder={child} depth={depth} onOpen={onOpen} />
      ))}
      {folder.files.map((entry) => {
        const name = entry.path.split('/').pop() ?? entry.path
        const type = fileTypeOf(name)
        return (
          <li key={entry.path}>
            <button
              type="button"
              className="cp-state flex w-full items-center gap-3 rounded-md px-3 py-2 text-left"
              onClick={() => onOpen(entry)}
            >
              <Icon
                name={entry.encrypted ? 'lock' : FILE_TYPE_ICON[type]}
                size={20}
                className="flex-none text-on-surface-variant"
              />
              <span className="min-w-0 flex-1 truncate text-body-m">{name}</span>
              <span className="flex-none text-body-s text-on-surface-variant tabular-nums">
                {entry.encrypted ? t('file.protected') : bytes(entry.size)}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function SubFolder({
  folder,
  depth,
  onOpen,
}: {
  folder: Folder
  depth: number
  onOpen: (entry: ZipEntry) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(depth === 0 && folder.folders.length + folder.files.length < 30)
  return (
    <li>
      <button
        type="button"
        className="cp-state flex w-full items-center gap-3 rounded-md px-3 py-2 text-left"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <m.span
          initial={false}
          animate={{ rotate: open ? 90 : 0 }}
          transition={springs.spatialFast}
          className="grid"
        >
          <Icon name="chevronRight" size={20} className="text-on-surface-variant" />
        </m.span>
        <Icon
          name={open ? 'folderOpen' : 'folder'}
          size={20}
          className="flex-none text-on-surface-variant"
        />
        <span className="min-w-0 flex-1 truncate text-body-m">{folder.name}</span>
        <span className="flex-none text-body-s text-on-surface-variant">
          {t('file.zipFiles', { count: countFiles(folder) })}
        </span>
      </button>
      <Reveal show={open}>
        <FolderList folder={folder} depth={depth + 1} onOpen={onOpen} />
      </Reveal>
    </li>
  )
}

/** An entry, unpacked and shown in its own viewer, with the way back to the listing. */
function Entry({
  source,
  entry,
  zipName,
  onBack,
}: {
  source: RangeSource
  entry: ZipEntry
  zipName: string
  onBack: () => void
}) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const name = entry.path.split('/').pop() ?? entry.path
  const [data, setData] = useState<Uint8Array | 'protected' | 'failed' | null>(null)
  useEffect(() => {
    if (entry.encrypted) return
    let cancelled = false
    void readEntry(source, entry)
      .then((out) => {
        if (!cancelled) setData(out)
      })
      .catch(() => {
        if (!cancelled) setData('failed')
      })
    return () => {
      cancelled = true
    }
  }, [source, entry])
  const shown = entry.encrypted ? 'protected' : data
  const blob = useMemo(
    () => (shown instanceof Uint8Array ? new Blob([shown as BlobPart]) : null),
    [shown],
  )
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-none items-center gap-1 border-b border-outline-variant px-1 py-1">
        <IconButton
          icon="arrowBack"
          label={t('file.backToZip', { name: zipName })}
          onClick={onBack}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-m">{entry.path}</span>
          <span className="block text-body-s text-on-surface-variant">{bytes(entry.size)}</span>
        </span>
        {shown instanceof Uint8Array && (
          <IconButton
            icon="download"
            label={t('file.downloadThis')}
            onClick={() => saveBlob(new Blob([shown as BlobPart]), name)}
          />
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        {shown === 'protected' ? (
          <p className="m-0 p-6 text-body-l">{t('file.zipPassword')}</p>
        ) : shown === 'failed' ? (
          <div className="flex flex-col items-start gap-3 p-6">
            <p className="m-0 text-body-l">{t('file.unreadable')}</p>
          </div>
        ) : blob ? (
          <FileBody
            kind={viewerOf(name)}
            name={name}
            fileId={`${zipName}/${entry.path}`}
            blob={blob}
            url={null}
            onDownload={() =>
              shown instanceof Uint8Array && saveBlob(new Blob([shown as BlobPart]), name)
            }
          />
        ) : (
          <div role="status" aria-label={t('file.loading')} className="p-4">
            <Skeleton className="h-40 rounded-md" />
          </div>
        )}
      </div>
    </div>
  )
}
