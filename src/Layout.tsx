import { useTranslation } from 'react-i18next'
import { Suspense } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { PageLoading } from './components/PageLoading'
import { useAuth } from './auth'
import { LanguageSwitch } from './components/LanguageSwitch'
import { Logo } from './components/Logo'
import { buttonClasses } from './components/styles'
import { useWindowClass } from './design/media'

/**
 * The site's frame around the public pages (landing, privacy, account deletion, not found): the
 * name, the language, a way into the app; the notice and links at the foot. The app itself has
 * its own frame (`AppShell`).
 */
export function Layout() {
  const { t } = useTranslation()
  const { isAuthenticated } = useAuth()
  const { compact } = useWindowClass()
  const location = useLocation()

  // Signing in from the header comes back to this page (the app from the landing page).
  const here = `${location.pathname}${location.search}`
  const signInHref =
    location.pathname === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(here)}`

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <Link
          to="/"
          className="flex items-center gap-3 rounded-full text-on-surface no-underline"
          aria-label={t('nav.homeSite')}
        >
          <Logo size={40} />
          <span className="text-title-l max-sm:sr-only">{t('app.name')}</span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitch short={compact} />
          {isAuthenticated ? (
            <Link to="/today" className={buttonClasses('filled', compact ? 'sm' : 'md')}>
              {t('home.openApp')}
            </Link>
          ) : (
            <Link to={signInHref} className={buttonClasses('tonal', compact ? 'sm' : 'md')}>
              {t('auth.signIn')}
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
        <div className="mx-auto max-w-6xl">
          <ErrorBoundary scope="page" resetKey={location.pathname}>
            <Suspense fallback={<PageLoading />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      <footer className="px-4 pt-8 pb-10 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 border-t border-outline-variant pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="m-0 text-body-m text-on-surface-variant">{t('layout.notOfficial')}</p>
          <nav aria-label={t('layout.links')} className="flex gap-6 text-body-m">
            <Link to="/privacy" className="cp-link">
              {t('layout.privacy')}
            </Link>
            <Link to="/account-deletion" className="cp-link">
              {t('layout.deleteAccount')}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
