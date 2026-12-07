import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import type { CellVariant } from './cells'
import { hhmm } from './dates'
import { classKind, KIND_ICON, shortOf, timeRange, type Cls } from './model'

/**
 * What a calendar cell says: the short name and the kind's mark, the room, and (when it's tall
 * enough) the kind and the times. It is drawn inside the moving cell, so it travels with it.
 */
export function CellText({
  c,
  compact,
  height,
  narrow = false,
  variant = 'plus',
}: {
  c: Cls
  compact: boolean
  height: number
  /** Shares a phone column with another class: only the short name fits. */
  narrow?: boolean
  /** D's own cell says the kind and the start under the room; the refined one keeps the whole
   * time at the cell's foot. */
  variant?: CellVariant
}) {
  const { t } = useTranslation()
  if (narrow) {
    return (
      <span
        className="block overflow-hidden text-label-s leading-4 font-bold whitespace-nowrap font-narrow"
        style={{ writingMode: 'vertical-rl' }}
      >
        {shortOf(c.o)}
      </span>
    )
  }
  const kind = classKind(c)
  const room = c.o.room ?? t('timetable.noRoom')
  const longRoom = room.length > 6
  const short = height < 40
  return (
    <>
      <span className="flex items-start justify-between gap-1">
        <span className="block truncate text-label-l leading-4.5 font-bold font-narrow">
          {shortOf(c.o)}
          {short && <span className="font-medium opacity-90">{` · ${room}`}</span>}
        </span>
        {!compact && !short && (
          <Icon name={KIND_ICON[kind]} size={16} className="mt-0.5 opacity-90" />
        )}
      </span>
      {!short && (
        <span
          className={`block truncate font-medium font-narrow ${
            compact && longRoom ? 'text-label-s' : 'text-label-m'
          }`}
        >
          {room}
        </span>
      )}
      {!compact && height > 70 && (
        <span
          className={`block truncate text-label-s tabular-nums opacity-90 ${
            variant === 'plus' ? 'mt-auto' : ''
          }`}
        >
          {`${t(`classKindShort.${c.o.kinds[0] ?? 'course'}`)}, ${
            variant === 'plus' ? timeRange(c) : hhmm(c.start)
          }`}
        </span>
      )}
      {compact && height > 84 && (
        <span className="block truncate text-label-s font-narrow opacity-90">
          {t(`classKindShort.${c.o.kinds[0] ?? 'course'}`)}
        </span>
      )}
      {compact && !short && (
        <Icon name={KIND_ICON[kind]} size={13} className="absolute right-1 bottom-1 opacity-90" />
      )}
    </>
  )
}

/** The same class as the class panel's header: the cell, grown up. */
export function CellHeaderText({ c }: { c: Cls }) {
  const { t } = useTranslation()
  const kind = classKind(c)
  return (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="text-headline-s font-semibold font-narrow">{shortOf(c.o)}</span>
        <span className="flex flex-none items-center gap-1.5 pt-1 text-label-l">
          <Icon name={KIND_ICON[kind]} size={18} />
          {c.o.kinds.map((k) => t(`classKind.${k}`)).join(' / ')}
        </span>
      </span>
      <span className="mt-1 block text-title-m">{c.o.subject}</span>
      <span className="mt-1 block text-body-m tabular-nums opacity-90">
        {t('timetable.cellHeader', {
          time: timeRange(c),
          room: c.o.room ?? t('timetable.noRoom'),
        })}
      </span>
    </>
  )
}
