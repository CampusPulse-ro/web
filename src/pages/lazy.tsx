import { lazy } from 'react'
import { pageLoaders as pages } from './loaders'

/** The pages loaded on demand (`loaders.ts`), as components for the routes. */
export const WeekPage = lazy(() => pages.week().then((m) => ({ default: m.WeekPage })))
export const DeadlinesPage = lazy(() =>
  pages.deadlines().then((m) => ({ default: m.DeadlinesPage })),
)
export const CoursesPage = lazy(() => pages.courses().then((m) => ({ default: m.CoursesPage })))
export const MessagesPage = lazy(() => pages.messages().then((m) => ({ default: m.MessagesPage })))
export const CoursePage = lazy(() => pages.course().then((m) => ({ default: m.CoursePage })))
export const ProfilePage = lazy(() => pages.profile().then((m) => ({ default: m.ProfilePage })))
export const SetupPage = lazy(() => pages.setup().then((m) => ({ default: m.SetupPage })))
export const SubjectsPage = lazy(() => pages.setup().then((m) => ({ default: m.SubjectsPage })))
export const PrivacyPage = lazy(() => pages.privacy().then((m) => ({ default: m.PrivacyPage })))
export const AccountDeletionPage = lazy(() =>
  pages.accountDeletion().then((m) => ({ default: m.AccountDeletionPage })),
)
export const NotFoundPage = lazy(() => pages.notFound().then((m) => ({ default: m.NotFoundPage })))
