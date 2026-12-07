import { useTranslation } from 'react-i18next'
import type { RoomLocation as Location } from '../api/client'
import { directionsUrl, useRoomPlace } from '../timetable/place'
import { Icon } from './Icon'

export interface RoomLocationProps {
  /** The room's place from the API (`location` on a room, `roomLocation` on a class); null when
   * the room isn't placed yet. */
  location: Location | null | undefined
  /** Without the address: for a list of rooms, where it would repeat. */
  compact?: boolean
}

/**
 * Where a room is: its building and floor (a "likely" building or floor says "probably"), the
 * address, Directions in Google Maps (a new tab), and the OpenStreetMap credit, since the
 * addresses and coordinates come from OSM (ODbL). The class detail shows it whole.
 */
export function RoomLocation({ location, compact = false }: RoomLocationProps) {
  const { t } = useTranslation()
  const place = useRoomPlace()
  if (!location) {
    return (
      <span className="text-body-m text-on-surface-variant">{t('rooms.location.unknown')}</span>
    )
  }

  const { building } = location

  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-body-m text-on-surface-variant">{place(location)}</span>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-body-s text-on-surface-variant">
        {!compact && <span>{building.address}</span>}
        <a
          href={directionsUrl(location)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('rooms.location.directionsTo', { building: building.shortName })}
          className="inline-flex items-center gap-1 text-label-l text-primary no-underline hover:underline"
        >
          <Icon name="directions" size={16} />
          {t('rooms.location.directions')}
        </a>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('rooms.location.creditLabel')}
          className="text-body-s text-on-surface-variant no-underline hover:underline"
        >
          {t('rooms.location.credit')}
        </a>
      </span>
    </span>
  )
}
