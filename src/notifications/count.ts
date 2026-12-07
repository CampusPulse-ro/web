import { useUnread } from '../api/useCvChat'
import { useAuth } from '../auth'

/** The inbox's unread count (from `/unread`; nothing without Campus Virtual). */
export function useNotificationCount() {
  const { user } = useAuth()
  const unread = useUnread(user?.uptLinked ?? false)
  return unread.data?.notifications ?? 0
}
