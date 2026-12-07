import { QueryClientProvider } from '@tanstack/react-query'
import { LazyMotion, MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './index.css'
// Initialises translations synchronously, before the first render.
import './i18n'
import { queryClient } from './api/queryClient'
import { AppShell } from './AppShell'
import { AuthProvider } from './auth'
import { restoreSavedSession } from './auth/session'
import { CampusVirtualConnectProvider } from './campusVirtual/CampusVirtualConnect'
import { SnackbarProvider } from './components/Snackbar'
import { Layout } from './Layout'
import { AccountDeletionPage } from './pages/AccountDeletionPage'
import { CampusVirtualCallbackPage } from './pages/CampusVirtualCallbackPage'
import { CoursePage } from './pages/CoursePage'
import { CoursesPage } from './pages/CoursesPage'
import { DeadlinesPage } from './pages/DeadlinesPage'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { ProfilePage } from './pages/ProfilePage'
import { SetupPage } from './pages/SetupPage'
import { SignInPage } from './pages/SignInPage'
import { TodayPage } from './pages/TodayPage'
import { WeekPage } from './pages/WeekPage'

/** The animation features, in their own chunk (src/design/motionFeatures.ts). */
const motionFeatures = () => import('./design/motionFeatures').then((module) => module.default)

/**
 * Renders the app (started by `main.tsx` when the URL isn't a sign-in answer), after putting this
 * browser's saved copy of the account's data in the cache, so a warm start shows it at once.
 *
 * Two frames: `Layout` (the site: landing, privacy, account deletion) and `AppShell` (the app:
 * navigation rail or bar, signed in only). Connecting Campus Virtual can start anywhere in the app
 * (`CampusVirtualConnectProvider`), and its answer comes back to a route of its own. Motion: the
 * `m` components, their features loaded after the first render, and reduced motion followed
 * everywhere (`reducedMotion="user"`).
 */
export async function renderApp() {
  await restoreSavedSession().catch(() => undefined)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <LazyMotion features={motionFeatures} strict>
            <MotionConfig reducedMotion="user">
              <BrowserRouter>
                <SnackbarProvider>
                  <CampusVirtualConnectProvider>
                    <Routes>
                      <Route element={<Layout />}>
                        <Route index element={<HomePage />} />
                        <Route path="privacy" element={<PrivacyPage />} />
                        <Route path="account-deletion" element={<AccountDeletionPage />} />
                        <Route path="*" element={<NotFoundPage />} />
                      </Route>
                      <Route path="sign-in" element={<SignInPage />} />
                      {/* Where the browser opens Campus Virtual's answer to a connect (#83). */}
                      <Route
                        path="campus-virtual/callback"
                        element={<CampusVirtualCallbackPage />}
                      />
                      <Route element={<AppShell />}>
                        <Route path="today" element={<TodayPage />} />
                        <Route path="week" element={<WeekPage />} />
                        <Route path="deadlines" element={<DeadlinesPage />} />
                        <Route path="courses" element={<CoursesPage />} />
                        <Route path="courses/:courseId" element={<CoursePage />} />
                        <Route path="profile" element={<ProfilePage />} />
                        <Route path="setup" element={<SetupPage />} />
                      </Route>
                      {/* Addresses from before the app's navigation (#80). */}
                      <Route path="app" element={<Navigate to="/today" replace />} />
                      <Route path="timetable" element={<Navigate to="/week" replace />} />
                      <Route path="account" element={<Navigate to="/profile" replace />} />
                    </Routes>
                  </CampusVirtualConnectProvider>
                </SnackbarProvider>
              </BrowserRouter>
            </MotionConfig>
          </LazyMotion>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}
