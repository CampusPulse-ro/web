import { useTranslation } from 'react-i18next'
import type { RoomLocation } from '../api/client'

/**
 * Directions to the building: Google Maps with its coordinates (the API's are the main entrance
 * where OpenStreetMap has one), which opens the Maps app on a phone.
 */
export function directionsUrl(location: RoomLocation): string {
  const { latitude, longitude } = location.building
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
}

/**
 * Where a room is, in words: "Electro A, floor 2". A "likely" building or floor says "probably";
 * null when the API hasn't placed the room yet.
 */
export function useRoomPlace() {
  const { t } = useTranslation()
  return (location: RoomLocation | null | undefined): string | null => {
    if (!location) return null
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
    return floorText
      ? t('rooms.location.buildingAndFloor', { building: buildingText, floor: floorText })
      : buildingText
  }
}
