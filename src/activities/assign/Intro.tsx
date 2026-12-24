import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCvActivity, type CvFileRef } from '../../api/useCampusVirtualActivities'
import { rememberFiles } from '../../files/meta'
import { useWorkspace } from '../../workspace/context'
import { fileRef } from '../refs'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useBytes } from '../../i18n/bytes'
import { FILE_ICON, kindOfFile } from './files'
import { OtherHtml } from '../OtherHtml'

const CLAMP = { 2: 'line-clamp-2', 4: 'line-clamp-4', 6: 'line-clamp-6' } as const

/** Campus Virtual's HTML as a block (`OtherHtml`): long text shows six lines (or `lines`), then More. */
export function HtmlContent({
  html,
  lines = 6,
  className,
  onElement,
}: {
  html: string
  /** Lines shown before More; null shows it all. */
  lines?: keyof typeof CLAMP | null
  className?: string
  /** The element the HTML is in, once it is (a quiz question puts its controls in its gaps). */
  onElement?: (element: HTMLElement | null) => void
}) {
  const { t } = useTranslation()
  const frame = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)

  useLayoutEffect(() => {
    const element = frame.current?.querySelector<HTMLElement>(':scope > .cp-html') ?? null
    if (element) setLong(element.scrollHeight > element.clientHeight + 4)
    onElement?.(element)
  }, [html, onElement])

  return (
    <div ref={frame} className="flex flex-col items-start gap-1">
      <OtherHtml
        html={html}
        className={`min-w-0 self-stretch ${className ?? 'text-body-l'} ${
          open || lines === null ? '' : CLAMP[lines]
        }`}
      />
      {(long || open) && (
        <Button
          variant="text"
          size="sm"
          className="-ml-3"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t('intro.less') : t('intro.more')}
        </Button>
      )}
    </div>
  )
}

/** An instruction file: opens in the file viewer, a panel of its own. */
export function FileRow({ file }: { file: CvFileRef }) {
  const bytes = useBytes()
  const ws = useWorkspace()
  return (
    <li>
      <button
        type="button"
        className="cp-state flex w-full items-center gap-3 rounded-md bg-surface-container-high px-3 py-2.5 text-left"
        data-panel-origin={fileRef(file.fileId)}
        onClick={(event) => {
          rememberFiles([file])
          ws.open(fileRef(file.fileId), event.currentTarget)
        }}
      >
        <Icon
          name={FILE_ICON[kindOfFile(file.name)]}
          size={20}
          className="text-on-surface-variant"
        />
        <span className="min-w-0 flex-1 truncate text-body-m">{file.name}</span>
        {file.size !== null && (
          <span className="text-body-s text-on-surface-variant tabular-nums">
            {bytes(file.size)}
          </span>
        )}
        <Icon name="chevronRight" size={18} className="text-on-surface-variant" />
      </button>
    </li>
  )
}

/** What the teacher wrote and attached: the activity's intro, then its files. */
export function Intro({ cmid }: { cmid: number }) {
  const { t } = useTranslation()
  const activity = useCvActivity(cmid)
  const data = activity.data
  if (!data || (!data.descriptionHtml && data.files.length === 0)) return null
  return (
    <section aria-label={t('intro.label')} className="flex flex-col gap-3">
      {data.descriptionHtml && <HtmlContent html={data.descriptionHtml} />}
      {data.files.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t('intro.files')}>
          {data.files.map((file) => (
            <FileRow key={file.fileId} file={file} />
          ))}
        </ul>
      )}
    </section>
  )
}
