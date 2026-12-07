import { useLocation } from 'react-router-dom'
import { useUnread } from '../api/useCvChat'
import { useAuth } from '../auth'
import type { IconName } from './Icon'

export interface Destination {
  path: string
  label: 'nav.today' | 'nav.week' | 'nav.deadlines' | 'nav.courses' | 'nav.messages'
  icon: IconName
  iconSelected: IconName
}

/** The app's top-level destinations, in the navigation bar and rail (Messages since #99,
 * Sebastian's decision). Profile is reached from the account avatar (top app bar on the phone, the
 * rail's foot on wider windows). */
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
  { path: '/messages', label: 'nav.messages', icon: 'chat', iconSelected: 'chatFill' },
]

/** Whether `path` is the current page or one under it. */
export function useIsCurrent() {
  const { pathname } = useLocation()
  return (path: string) => pathname === path || pathname.startsWith(`${path}/`)
}

/** Unread counts on the destinations: Messages has the unread conversations (`/unread`). */
export function useNavBadges(): Record<string, number> {
  const { user } = useAuth()
  const unread = useUnread(user?.uptLinked ?? false)
  return { '/messages': unread.data?.messages ?? 0 }
}
