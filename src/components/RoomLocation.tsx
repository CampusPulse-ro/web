import { useTranslation } from 'react-i18next'
import type { RoomLocation as Location } from '../api/client'
import { Icon } from './Icon'
import { textLinkClasses } from './styles'

/**
 * Directions to the building on the web: Google Maps with the coordinates (the API's are the main
 * entrance where OpenStreetMap has one).
 */
function directionsUrl(location: Location): string {
  const { latitude, longitude } = location.building
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
}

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
 * addresses and coordinates come from OSM (ODbL). Built for the timetable's classes (#33):
 * compact under a class in a list, full in the class detail. Renders nowhere yet.
 */
export function RoomLocation({ location, compact = false }: RoomLocationProps) {
  const { t } = useTranslation()
  if (!location) {
    return <span className="text-body-small text-ink-muted">{t('rooms.location.unknown')}</span>
  }

  const { building, buildingConfidence, floor, floorConfidence } = location
  const buildingText =
    buildingConfidence === 'likely'
      ? t('rooms.location.probablyBuilding', { building: building.shortName })
      : building.shortName
  const floorName =
    floor === null
      ? null
      : floor === 0
        ? t('rooms.location.groundFloor')
        : floor < 0
          ? t('rooms.location.basement')
          : t('rooms.location.floor', { floor })
  const floorText =
    floorName && floorConfidence === 'likely'
      ? t('rooms.location.probably', { place: floorName })
      : floorName

  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-body-small text-ink-soft">
        {floorText
          ? t('rooms.location.buildingAndFloor', { building: buildingText, floor: floorText })
          : buildingText}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-ink-muted">
        {!compact && <span>{building.address}</span>}
        <a
          href={directionsUrl(location)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('rooms.location.directionsTo', { building: building.shortName })}
          className={`inline-flex items-center gap-1 text-label ${textLinkClasses}`}
        >
          {t('rooms.location.directions')}
          <Icon name="external" size={14} />
        </a>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('rooms.location.creditLabel')}
          className="text-caption text-ink-muted underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t('rooms.location.credit')}
        </a>
      </span>
    </span>
  )
}
