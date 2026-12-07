import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'

const timeKey = (fileId: string) => `campuspulse.files.time.${fileId}`

/** "12:31", "1:02:05". */
function clock(seconds: number): string {
  const s = Math.floor(seconds % 60)
  const m = Math.floor(seconds / 60) % 60
  const h = Math.floor(seconds / 3600)
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/**
 * A video or audio file with the browser's own controls (keyboard, speed, picture in picture):
 * streamed through a short-lived link, which is replaced when it expires mid-way, going on from
 * the same time. The position is remembered per file ("Continue from 12:31"). A codec the browser
 * can't play says so. Give it `key={src}`: a new source starts it afresh.
 */
export function MediaView({
  fileId,
  name,
  src,
  audio,
  freshUrl,
  onDownload,
}: {
  fileId: string
  name: string
  src: string
  audio: boolean
  /** A new link, when the one playing has expired (null: the file came from the device). */
  freshUrl: (() => Promise<string>) | null
  onDownload: () => void
}) {
  const { t } = useTranslation()
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const [url, setUrl] = useState(src)
  const [failed, setFailed] = useState(false)
  const [resume, setResume] = useState<number | null>(null)
  const recovering = useRef<{ at: number; playing: boolean } | null>(null)
  const lastRefresh = useRef(0)
  const lastSaved = useRef(0)
  // Where playback was and whether it was playing, as last seen (an error may reset the element).
  const position = useRef(0)
  const playing = useRef(false)

  const onLoaded = () => {
    const element = media.current
    if (!element) return
    const back = recovering.current
    if (back) {
      // A fresh link: on from where it was.
      element.currentTime = back.at
      if (back.playing) void element.play().catch(() => undefined)
      recovering.current = null
      return
    }
    const saved = Number(localStorage.getItem(timeKey(fileId)))
    if (saved > 5 && (!element.duration || saved < element.duration - 5)) setResume(saved)
  }

  const onError = () => {
    const element = media.current
    // An expired link fails the next range request: ask for a new one (not more than once in 30 s).
    if (freshUrl && element && Date.now() - lastRefresh.current > 30_000) {
      lastRefresh.current = Date.now()
      recovering.current = { at: position.current, playing: playing.current }
      void freshUrl()
        .then(setUrl)
        .catch(() => setFailed(true))
      return
    }
    setFailed(true)
  }

  const onTime = () => {
    const element = media.current
    if (element && !recovering.current) position.current = element.currentTime
    if (!element || Date.now() - lastSaved.current < 5000) return
    lastSaved.current = Date.now()
    try {
      if (element.currentTime > 5 && element.currentTime < element.duration - 5)
        localStorage.setItem(timeKey(fileId), String(Math.floor(element.currentTime)))
      else localStorage.removeItem(timeKey(fileId))
    } catch {
      // storage blocked: the position isn't remembered
    }
  }

  if (failed)
    return (
      <div className="flex flex-col items-start gap-3 p-6">
        <p className="m-0 text-body-l">{audio ? t('file.cantPlayAudio') : t('file.cantPlay')}</p>
        <Button variant="tonal" icon="download" onClick={onDownload}>
          {t('file.download')}
        </Button>
      </div>
    )

  const props = {
    src: url,
    controls: true,
    preload: 'metadata' as const,
    onLoadedMetadata: onLoaded,
    onError,
    onTimeUpdate: onTime,
    onPlay: () => (playing.current = true),
    onPause: () => {
      // A pause the browser makes on a failed request isn't the student's.
      if (!recovering.current && !media.current?.error) playing.current = false
    },
  }
  return (
    <div className={`flex flex-col gap-3 ${audio ? 'p-5' : 'h-full'}`}>
      {audio ? (
        <>
          <p className="m-0 flex items-center gap-2 text-title-m">
            <Icon name="audioFile" className="text-on-surface-variant" />
            {name}
          </p>
          <audio ref={media} {...props} className="w-full" />
        </>
      ) : (
        <video
          ref={media}
          {...props}
          className="h-full max-h-full w-full bg-surface-container-lowest object-contain"
        />
      )}
      {resume !== null && (
        <div className={audio ? '' : 'absolute top-3 left-3'}>
          <Button
            variant="tonal"
            size="sm"
            icon="history"
            onClick={() => {
              if (media.current) media.current.currentTime = resume
              setResume(null)
            }}
          >
            {t('file.continueFrom', { time: clock(resume) })}
          </Button>
        </div>
      )}
    </div>
  )
}
