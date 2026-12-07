import { useTranslation } from 'react-i18next'
import { openCvFile, useCvActivity, type CvFileRef } from '../api/useCampusVirtualActivities'
import { useCvFileLinks, type CvLink as CvLinkTarget } from '../api/useCvCourses'
import { IconButton } from '../components/IconButton'
import { Icon } from '../components/Icon'
import { Skeleton } from '../components/Skeleton'
import { useSnackbar } from '../components/snackbarContext'
import { VisuallyHidden } from '../components/VisuallyHidden'
import { FILE_TYPE_ICON, fileTypeOf, linkPlace } from '../courses/model'
import { useBytes } from '../i18n/bytes'
import { HtmlContent } from './assign/Intro'
import { CvLink } from './CvLink'
import type { PanelInfo } from './info'

/**
 * The course's material in the activity view (`courses-ux/03`): a page's text, a file or a
 * folder's files (open in a new tab or download, through a short-lived link, until the file
 * viewer comes), a link with where it goes (a YouTube video plays here), a label's text. A
 * restricted one says why.
 */
export function MaterialView({ info }: { info: Extract<PanelInfo, { kind: 'cv' }> }) {
  const { t } = useTranslation()
  const activity = useCvActivity(info.cmid)
  const data = activity.data
  if (activity.isPending)
    return (
      <div role="status" aria-label={t('activity.loading')} className="flex flex-col gap-2">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-16 rounded-lg" />
      </div>
    )
  if (!data)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="m-0 text-body-l text-on-surface-variant">{t('material.failed')}</p>
        {info.cvUrl && <CvLink href={info.cvUrl} variant="tonal" />}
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

  const intro = data.descriptionHtml ? <HtmlContent html={data.descriptionHtml} /> : null
  return (
    <div className="flex flex-col gap-4">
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
          <Files files={data.files} folder={data.modName === 'folder'} />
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
  return (
    <div className="flex flex-col gap-3">
      {link.embedUrl && (
        <div className="aspect-video w-full overflow-hidden rounded-lg bg-surface-container-highest">
          <iframe
            src={link.embedUrl}
            title={name}
            className="size-full border-0"
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          />
        </div>
      )}
      <a
        href={link.url}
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

/** A file's or a folder's files: an image shows here; each opens or downloads in a new tab. */
function Files({ files, folder }: { files: CvFileRef[]; folder: boolean }) {
  const { t } = useTranslation()
  const bytes = useBytes()
  const snack = useSnackbar()
  const images = files.filter((file) => fileTypeOf(file.name, file.mimeType) === 'image')
  const links = useCvFileLinks(images.slice(0, 6).map((file) => file.fileId)).data
  const open = (file: CvFileRef, download = false) =>
    void openCvFile(file.fileId, download).then((ok) => {
      if (!ok) snack(t('intro.fileFailed'))
    })
  if (files.length === 0)
    return <p className="m-0 text-body-m text-on-surface-variant">{t('material.noFiles')}</p>
  return (
    <ul className="cp-list" aria-label={folder ? t('material.folderFiles') : t('material.file')}>
      {files.map((file) => {
        const type = fileTypeOf(file.name, file.mimeType)
        const preview = links?.get(file.fileId)
        return (
          <li key={file.fileId} className="flex flex-col bg-surface-container">
            {preview && (
              <img
                src={preview}
                alt={file.name}
                className="max-h-80 w-full bg-surface-container-highest object-contain"
              />
            )}
            <div className="cp-item">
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
              <span className="cp-item-trail -mr-2 flex-row gap-0">
                <IconButton
                  icon="openInNew"
                  label={t('material.openNamed', { name: file.name })}
                  onClick={() => open(file)}
                />
                <IconButton
                  icon="download"
                  label={t('material.downloadNamed', { name: file.name })}
                  onClick={() => open(file, true)}
                />
              </span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
