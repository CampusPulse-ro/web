import { Suspense, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { RunningQuizChip } from './activities/quiz/RunningQuizChip'
import { ErrorBoundary } from './components/ErrorBoundary'
import { PageFlight } from './components/PageFlight'
import { PageLoading } from './components/PageLoading'
import { ProtectedRoute, useAuth } from './auth'
import { useAccountLanguage } from './auth/accountLanguage'
import { QuizNotices } from './activities/quiz/QuizNotices'
import { LinkUptCode } from './auth/LinkUptCode'
import { CampusVirtualOffer } from './campusVirtual/CampusVirtualConnect'
import { Avatar } from './components/Avatar'
import { Logo } from './components/Logo'
import { NavBar, NavRail } from './components/Navigation'
import { useIsCurrent } from './components/destinations'
import { useReducedMotion, useWindowClass } from './design/media'
import { useWorkspace } from './workspace/context'
import { dockWidth, refsOf } from './workspace/layout'
import { UnsentNotice } from './messages/UnsentNotice'
import { glidePage, settlePlace } from './workspace/pagePlace'
import { Workspace } from './workspace/Workspace'
import { NotificationBell } from './notifications/NotificationBell'
import { useNotificationCount } from './notifications/count'
import { WorkspaceProvider } from './workspace/WorkspaceProvider'

/**
 * The app's frame (prototype D): signed in only (otherwise the sign-in screen, at the same
 * address). Wider windows: the navigation rail, the logo on top and Profile at its foot. The
 * phone: the navigation bar at the bottom (Today, Week, Deadlines, Courses); Profile opens from
 * the avatar in each page's top app bar and, like timetable setup, hides the bar. Each page brings its own top app bar.
 * The workspace (`workspace/`) lives here, above the pages: Campus Virtual activities open in
 * panels beside the page, which stay open from page to page; docked ones narrow the page area.
 */
export function AppShell() {
  return (
    <ProtectedRoute>
      <WorkspaceProvider>
        <Shell />
      </WorkspaceProvider>
    </ProtectedRoute>
  )
}

function Shell() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { compact } = useWindowClass()
  const { pathname } = useLocation()
  const isCurrent = useIsCurrent()
  const profile = isCurrent('/profile')
  // Screens of their own on the phone (a way back, no navigation bar): a course's page too.
  const detail = profile || isCurrent('/setup') || /^\/courses\/\d+/.test(pathname)
  const main = useRef<HTMLElement>(null)
  const ws = useWorkspace()
  // Docked panels take the page area's right side.
  const dock = ws.windowClass === 'expanded' ? dockWidth(ws.layout) : 0
  // On the phone an open panel is a screen over the page.
  const screenOpen = refsOf(ws.layout).length > 0

  useTitleCount(useNotificationCount())
  useAccountLanguage(user)

  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-label-l text-on-primary focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
      >
        {t('nav.skip')}
      </a>
      {!compact && (
        <NavRail
          top={
            <Link
              to="/today"
              aria-label={t('nav.home')}
              className="grid place-items-center rounded-full"
            >
              <Logo size={48} />
            </Link>
          }
          bottom={
            <>
              <RunningQuizChip as="rail" />
              <NotificationBell rail />
              <Link
                to="/profile"
                className="cp-nav-item"
                aria-current={profile ? 'page' : undefined}
              >
                <span className="cp-nav-ind">
                  <Avatar user={user} size={28} />
                </span>
                <span className="cp-nav-label text-label-m">{t('nav.profile')}</span>
              </Link>
            </>
          }
        />
      )}
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        // Covered by a maximised panel: nothing under it can be reached with Tab.
        inert={ws.windowClass === 'expanded' && ws.layout.maximised !== null}
        className={`outline-none ${compact ? (detail ? 'pb-8' : 'pb-24') : 'pl-24'}`}
        style={dock ? { marginRight: dock } : undefined}
      >
        <ErrorBoundary scope="page" resetKey={pathname}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <PageGlide main={main} dock={dock} />
      <PageFlight main={main} />
      {compact && !detail && <NavBar />}
      <Workspace />
      {/* An opened screen has it at its own foot. */}
      {compact && !screenOpen && <RunningQuizChip as="chip" />}
      <CampusVirtualOffer />
      <LinkUptCode />
      <UnsentNotice />
      <QuizNotices />
    </>
  )
}

/**
 * The page beside a dock that changes size. It takes its new width at once (animating it would lay
 * the page out again every frame), but what the student was looking at stays where it was, and a
 * sideways shift glides as the panel flies (#206). A component of its own between the page and the
 * panels, so that it runs before a leaving panel looks for its row.
 */
function PageGlide({ main, dock }: { main: RefObject<HTMLElement | null>; dock: number }) {
  const reduced = useReducedMotion()
  const last = useRef(dock)
  const glide = useRef<Animation[]>([])
  useLayoutEffect(() => {
    if (last.current === dock) return
    last.current = dock
    // One still on its way: the new one starts from where it had got to (`holdPlace` saw it there).
    for (const animation of glide.current) animation.cancel()
    const { x, y } = settlePlace()
    glide.current = reduced || !main.current ? [] : glidePage(main.current, x, y)
  }, [dock, main, reduced])
  return null
}

/**
 * "(3) Today · CampusPulse": the inbox's unread count in the tab's title (`courses-ux/09` §9.2).
 * Pages set their own `<title>`; this puts the count back in front whenever one changes it.
 */
function useTitleCount(count: number) {
  useEffect(() => {
    const strip = (title: string) => title.replace(/^\(\d+\+?\) /, '')
    const apply = () => {
      const base = strip(document.title)
      const next = count > 0 ? `(${count > 99 ? '99+' : count}) ${base}` : base
      if (document.title !== next) document.title = next
    }
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(document.head, { subtree: true, childList: true, characterData: true })
    return () => {
      observer.disconnect()
      document.title = strip(document.title)
    }
  }, [count])
}
