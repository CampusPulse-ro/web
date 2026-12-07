import { useLocation } from 'react-router-dom'
import type { IconName } from './Icon'

export interface Destination {
  path: string
  label: 'nav.today' | 'nav.week' | 'nav.deadlines' | 'nav.courses'
  icon: IconName
  iconSelected: IconName
}

/** The app's top-level destinations, in the navigation bar and rail. Profile is reached from the
 * account avatar (top app bar on the phone, the rail's foot on wider windows). */
export const destinations: Destination[] = [
  { path: '/today', label: 'nav.today', icon: 'today', iconSelected: 'todayFill' },
  {
    path: '/week',
    label: 'nav.week',
    icon: 'calendarViewWeek',
    iconSelected: 'calendarViewWeekFill',
  },
  {
    path: '/deadlines',
    label: 'nav.deadlines',
    icon: 'assignment',
    iconSelected: 'assignmentFill',
  },
  { path: '/courses', label: 'nav.courses', icon: 'menuBook', iconSelected: 'menuBookFill' },
]

/** Whether `path` is the current page or one under it. */
export function useIsCurrent() {
  const { pathname } = useLocation()
  return (path: string) => pathname === path || pathname.startsWith(`${path}/`)
}
