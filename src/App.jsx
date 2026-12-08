import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { SvgDefs } from './components/Botanicals.jsx'
import SiteNav from './components/SiteNav.jsx'
import CalculatorPage from './pages/CalculatorPage.jsx'
import TasksPage from './pages/TasksPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import LandingPage from './pages/LandingPage.jsx'
import { isReturningVisitor } from './lib/visitMarker.js'
import AccountProvider from './account/AccountProvider.jsx'
import { useAccount } from './account/accountContext.js'

// Account pages are loaded only when visited, so guests never download them.
const LoginPage = lazy(() => import('./pages/auth/LoginPage.jsx'))
const SignupPage = lazy(() => import('./pages/auth/SignupPage.jsx'))
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage.jsx'))
const UpdatePasswordPage = lazy(() => import('./pages/auth/UpdatePasswordPage.jsx'))
const AuthCallbackPage = lazy(() => import('./pages/auth/AuthCallbackPage.jsx'))
const AccountPage = lazy(() => import('./pages/auth/AccountPage.jsx'))
const AccountOverlays = lazy(() => import('./account/AccountOverlays.jsx'))
// Legal pages: public, available with or without accounts, loaded only when visited.
const PrivacyPage = lazy(() => import('./pages/legal/PrivacyPage.jsx'))
const TermsPage = lazy(() => import('./pages/legal/TermsPage.jsx'))

const SITE_NAME = 'מתחתנים בראש שקט'
const LANDING_TITLE = `${SITE_NAME} · החתונה שלכם, הכל במקום אחד`
const TITLES = {
  '/': LANDING_TITLE,
  '/welcome': LANDING_TITLE,
  '/budget': `${SITE_NAME} · מחשבון תקציב חתונה`,
  '/tasks': `המשימות שלנו · ${SITE_NAME}`,
  '/login': `כניסה · ${SITE_NAME}`,
  '/signup': `יצירת חשבון · ${SITE_NAME}`,
  '/reset-password': `שחזור סיסמה · ${SITE_NAME}`,
  '/update-password': `סיסמה חדשה · ${SITE_NAME}`,
  '/auth/callback': `אימות · ${SITE_NAME}`,
  '/account': `החשבון שלנו · ${SITE_NAME}`,
  '/privacy': `מדיניות הפרטיות · ${SITE_NAME}`,
  '/terms': `תנאי השימוש · ${SITE_NAME}`,
}

/**
 * On client-side navigation: update the document title, scroll to the top and move
 * focus to the new page's heading so screen-reader users hear the page change.
 * The first render keeps the browser's default focus and scroll (e.g. #anchors).
 */
function RouteAnnouncer() {
  const { pathname } = useLocation()
  const isFirst = useRef(true)

  useEffect(() => {
    document.title = TITLES[pathname] ?? `הדף לא נמצא · ${SITE_NAME}`
    if (isFirst.current) {
      isFirst.current = false
      return
    }
    window.scrollTo?.(0, 0)
    document.getElementById('page-title')?.focus({ preventScroll: true })
  }, [pathname])

  return null
}

const ACCOUNT_ROUTES = [
  ['/login', LoginPage],
  ['/signup', SignupPage],
  ['/reset-password', ResetPasswordPage],
  ['/update-password', UpdatePasswordPage],
  ['/auth/callback', AuthCallbackPage],
  ['/account', AccountPage],
]

/** Import / conflict dialogs and account notices — only for signed-in couples. */
function SignedInOverlays() {
  const { status } = useAccount()
  if (status !== 'signed-in') return null
  return <Suspense fallback={null}><AccountOverlays /></Suspense>
}

/**
 * `/` is the public front door for new visitors. Anyone who has used the app in this browser
 * (session, real data, or the visit marker) goes straight to the calculator — decided
 * synchronously from localStorage, so there is no flash and no redirect loop.
 * `/welcome` always shows the landing page, so returning users can revisit it on purpose.
 */
function HomeRoute() {
  const { search, hash } = useLocation()
  // Old links to the calculator section (/#calculator) keep pointing at the calculator.
  const [returning] = useState(() => hash === '#calculator' || isReturningVisitor())
  return returning ? <Navigate to={{ pathname: '/budget', search, hash }} replace /> : <LandingPage />
}

function AppRoutes() {
  const { enabled } = useAccount()
  return (
    <Suspense fallback={<div className="app-inner"><p className="document-state" role="status"><span className="spinner" aria-hidden="true" /></p></div>}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/welcome" element={<LandingPage />} />
        <Route path="/budget" element={<CalculatorPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        {enabled && ACCOUNT_ROUTES.map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}

/**
 * @param {{ account?: { enabled?: boolean, loadRuntime?: () => Promise<object> } }} props
 *   Account options are for tests; in production they come from the public build configuration.
 */
function App({ account }) {
  return (
    <AccountProvider {...account}>
      <SvgDefs />
      <RouteAnnouncer />
      <a className="skip-link" href="#main-content">דלגו לתוכן הראשי</a>
      <div className="app">
        <SiteNav />
        <SignedInOverlays />
        <AppRoutes />
      </div>
    </AccountProvider>
  )
}

export default App
