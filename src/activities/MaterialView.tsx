import { AnimatePresence, m } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useEffect, useMemo, useState } from 'react'
import { useCvActivity } from '../api/useCampusVirtualActivities'
import type { CvLink as CvLinkTarget } from '../api/useCvCourses'
import { Button } from '../components/Button'
import { IconButton } from '../components/IconButton'
import { Icon } from '../components/Icon'
import { Reveal } from '../components/Reveal'
import { Skeleton } from '../components/Skeleton'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { LoadError, NothingSaved } from '../components/LoadStates'
import { useSnackbar } from '../components/snackbarContext'
import { waitingOffline } from '../api/queryState'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { useDeviceFiles } from '../files/device'
import { FileViewer } from '../files/FileViewer'
import { viewerOf } from '../files/kinds'
import { rememberFiles, type FileInfo } from '../files/meta'
import { useWorkspace } from '../workspace/context'
import { fileRef } from './refs'
import { FILE_TYPE_ICON, fileTypeOf, linkPlace } from '../courses/model'
import { useBytes } from '../i18n/bytes'
import { springs } from '../design/motion'
import { HtmlContent } from './assign/Intro'
import { CvLink } from './CvLink'
import { listedMaterial, type PanelInfo } from './info'
import { videoAddress, webAddress } from '../addresses'

/** Where a material's files belong (their course and activity). */
type FileContext = Pick<FileInfo, 'courseId' | 'cmid' | 'cvUrl'>

/**
 * The course's material in the activity view (`courses-ux/03`): a page's text, a file in the file
 * viewer, a folder's files, a link with where it goes (a YouTube video plays here), a label's
 * text. A restricted one says why.
 */
export function MaterialView({ info }: { info: Extract<PanelInfo, { kind: 'cv' }> }) {
  const { t } = useTranslation()
  const activity = useCvActivity(info.cmid)
  // What the course page listed shows at once; a description comes with the activity (#210).
  const data = activity.data ?? listedMaterial(info.cmid)
  const [late] = useState(() => !activity.data)
  if (!data && waitingOffline(activity)) return <NothingSaved />
  if (!data && activity.isPending)
    return (
      <div role="status" aria-label={t('activity.loading')} className="flex flex-col gap-2">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-16 rounded-lg" />
      </div>
    )
  if (!data)
    return (
      <div className="flex flex-col items-start gap-3">
        <LoadError
          className="self-stretch"
          onRetry={() => void activity.refetch()}
          retrying={activity.isFetching}
        >
          {t('material.failed')}
        </LoadError>
        {info.cvUrl && <CvLink href={info.cvUrl} className="-ml-3" />}
      </div>
    )
  if (!data.available)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="m-0 flex items-start gap-2 text-body-l">
          <Icon name="lock" size={20} className="mt-0.5 text-on-surface-variant" />
          {data.restriction ?? t('course.item.restricted')}
        </p>
        {info.cvUrl && <CvLink href={info.cvUrl} />}
      </div>
    )

  const text = data.descriptionHtml ? <HtmlContent html={data.descriptionHtml} /> : null
  const intro = late ? (
    <Reveal show={text !== null} closedClassName="-mt-4">
      {text}
    </Reveal>
  ) : (
    text
  )
  return (
    <div className="flex flex-col gap-4">
      <SavedDataNotice query={activity} />
      {data.modName === 'page' && data.pageHtml ? (
        <>
          {intro}
          <HtmlContent html={data.pageHtml} lines={null} />
        </>
      ) : data.modName === 'url' && data.link ? (
        <>
          {intro}
          <LinkCard link={data.link} name={data.name} />
        </>
      ) : data.modName === 'resource' || data.modName === 'folder' ? (
        <>
          {intro}
          <Files
            files={data.files}
            folder={data.modName === 'folder'}
            name={data.name}
            courseId={data.courseId}
            cmid={data.cmid}
            cvUrl={data.cvUrl}
          />
        </>
      ) : (
        <>
          {intro}
          {data.modName !== 'label' && (
            <p className="m-0 text-body-m text-on-surface-variant">{t('cvOnly.reason')}</p>
          )}
        </>
      )}
      {info.cvUrl && <CvLink href={info.cvUrl} className="-ml-3 self-start" />}
    </div>
  )
}

/** A link item: where it goes, and Open; a YouTube video plays in place. */
function LinkCard({ link, name }: { link: CvLinkTarget; name: string }) {
  const { t } = useTranslation()
  const video = videoAddress(link.embedUrl)
  return (
    <div className="flex flex-col gap-3">
      {video && (
        <div className="aspect-video w-full overflow-hidden rounded-lg bg-surface-container-highest">
          <iframe
            src={video}
            title={name}
            className="size-full border-0"
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          />
        </div>
      )}
      <a
        href={webAddress(link.url)}
        target="_blank"
        rel="noopener noreferrer"
        className="cp-state flex items-center gap-3 rounded-lg bg-surface-container-high px-4 py-3 no-underline"
      >
        <Icon
          name={link.service === 'youtube' ? 'smartDisplay' : 'link'}
          className="text-on-surface-variant"
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body-l">{linkPlace(link)}</span>
          <span className="truncate text-body-s text-on-surface-variant">{link.url}</span>
        </span>
        <Icon name="openInNew" size={20} className="text-on-surface-variant" />
        <VisuallyHidden>{t('activity.newTab')}</VisuallyHidden>
      </a>
    </div>
  )
}

/**
 * A resource's file in the viewer right here; a folder's files as rows, one opened in the viewer
 * inside this panel (Open beside puts it in a panel of its own).
 */
function Files({
  files,
  folder,
  name,
  courseId,
  cmid,
  cvUrl,
}: { files: FileInfo[]; folder: boolean; name: string } & FileContext) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const ws = useWorkspace()
  const snack = useSnackbar()
  const device = useDeviceFiles()
  const [open, setOpen] = useState<FileInfo | null>(null)
  // Which way the last step went, for the slide (1: the next image).
  const [direction, setDirection] = useState(1)
  const [zipping, setZipping] = useState<number | null>(null)
  const all = useMemo(
    () => files.map((file) => ({ ...file, courseId, cmid, cvUrl })),
    [files, courseId, cmid, cvUrl],
  )
  useEffect(() => rememberFiles(all), [all])

  if (all.length === 0)
    return <p className="m-0 text-body-m text-on-surface-variant">{t('material.noFiles')}</p>
  if (!folder && all.length === 1) return <FileViewer info={all[0]} />

  // The folder's images, in order: an open one steps to the previous or next (← →, "2 of 5").
  const images = all.filter((file) => viewerOf(file.name, file.mimeType) === 'image')
  const at = open ? images.findIndex((file) => file.fileId === open.fileId) : -1
  const step = (delta: -1 | 1) => {
    if (at < 0 || images.length < 2) return
    setDirection(delta)
    setOpen(images[(at + delta + images.length) % images.length])
  }

  if (open)
    return (
      <div
        className="flex flex-col gap-2"
        onKeyDown={(event) => {
          if (at < 0 || event.altKey || event.ctrlKey || event.metaKey) return
          const target = event.target as HTMLElement
          if (target.closest('input, textarea, select, [contenteditable="true"]')) return
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            step(event.key === 'ArrowLeft' ? -1 : 1)
          }
        }}
      >
        <div className="-ml-2 flex items-center gap-1">
          <Button variant="text" icon="arrowBack" onClick={() => setOpen(null)}>
            {t('material.allFiles', { count: all.length })}
          </Button>
          <span className="flex-1" />
          {at >= 0 && images.length > 1 && (
            <>
              <IconButton
                icon="chevronLeft"
                label={t('material.previousImage')}
                onClick={() => step(-1)}
              />
              <span className="text-label-l text-on-surface-variant tabular-nums">
                {t('material.imageOf', { at: at + 1, count: images.length })}
              </span>
              <IconButton
                icon="chevronRight"
                label={t('material.nextImage')}
                onClick={() => step(1)}
              />
            </>
          )}
          <IconButton
            icon="dockToLeft"
            label={t('material.openBeside', { name: open.name })}
            onClick={(event) => {
              ws.open(fileRef(open.fileId), event.currentTarget)
              setOpen(null)
            }}
          />
        </div>
        <div className="relative overflow-x-clip">
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <m.div
              key={open.fileId}
              custom={direction}
              variants={{
                enter: (d: number) => ({ x: d * 48, opacity: 0 }),
                center: { x: 0, opacity: 1 },
                exit: (d: number) => ({ x: d * -48, opacity: 0 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ x: springs.spatialDefault, opacity: springs.effectsDefault }}
            >
              <FileViewer info={open} heading />
            </m.div>
          </AnimatePresence>
        </div>
      </div>
    )

  const total = all.reduce((sum, file) => sum + (file.size ?? 0), 0)
  const zipAll = async () => {
    setZipping(0)
    try {
      const { downloadAll } = await import('../files/downloadAll')
      await downloadAll(all, name, { onFile: (done) => setZipping(done) })
    } catch (error) {
      const file = (error as { file?: FileInfo }).file
      snack(file ? t('material.zipFailedFile', { name: file.name }) : t('material.zipFailed'))
    } finally {
      setZipping(null)
    }
  }
  return (
    <div className="flex flex-col gap-3">
      {folder && all.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-body-m text-on-surface-variant" aria-live="polite">
            {zipping !== null
              ? t('material.zipping', { done: zipping, count: all.length })
              : [t('course.item.folder', { count: all.length }), total ? bytes(total) : null]
                  .filter(Boolean)
                  .join(', ')}
          </p>
          <Button
            variant="tonal"
            icon="download"
            loading={zipping !== null}
            onClick={() => void zipAll()}
          >
            {t('material.downloadAll')}
          </Button>
        </div>
      )}
      <ul className="cp-list" aria-label={folder ? t('material.folderFiles') : t('material.file')}>
        {all.map((file) => {
          const type = fileTypeOf(file.name, file.mimeType)
          const saved = device[file.fileId]?.saved
          return (
            <li key={file.fileId}>
              <button
                type="button"
                className="cp-item cp-item--three cp-state w-full text-left"
                data-panel-origin={fileRef(file.fileId)}
                onClick={() => setOpen(file)}
              >
                <span className="cp-item-lead">
                  <Icon name={FILE_TYPE_ICON[type]} />
                </span>
                <span className="cp-item-body">
                  <span className="text-body-l [overflow-wrap:anywhere]">{file.name}</span>
                  <span className="text-body-m text-on-surface-variant">
                    {[t(`course.fileType.${type}`), file.size ? bytes(file.size) : null]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
                {saved && (
                  <span className="cp-item-trail flex-row items-center gap-1 text-label-m text-on-surface-variant">
                    <Icon name="cloudDone" size={18} />
                    {t('file.saved')}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
