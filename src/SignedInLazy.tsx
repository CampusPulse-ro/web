import { lazy, Suspense, useState } from 'react'
import { ProtectedRoute } from './auth'
import { PageLoading } from './components/PageLoading'
import { signedInLoader, signedInNow } from './signedInLoader'

const LoadedShell = lazy(() => signedInLoader().then((m) => ({ default: m.AppShell })))
const LoadedToday = lazy(() => signedInLoader().then((m) => ({ default: m.TodayPage })))

/** The app's frame, for a signed-in student; anyone else gets the sign-in screen at the same address,
 * without its code. */
export function AppShell() {
  return (
    <ProtectedRoute>
      <Shell />
    </ProtectedRoute>
  )
}

function Shell() {
  const [View] = useState(() => signedInNow()?.AppShell ?? LoadedShell)
  return (
    <Suspense fallback={<PageLoading />}>
      <View />
    </Suspense>
  )
}

/** Today: with the frame, which is there before it. */
export function TodayPage() {
  const [View] = useState(() => signedInNow()?.TodayPage ?? LoadedToday)
  return <View />
}
