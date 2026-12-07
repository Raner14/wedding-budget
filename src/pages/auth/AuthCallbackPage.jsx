import { Link, Navigate } from 'react-router'
import AuthLayout from './AuthLayout.jsx'
import { useAuthRuntime } from './useAuthRuntime.js'

/** Supabase errors arrive in the query string or in the hash. */
function linkError() {
  const params = new URLSearchParams(globalThis.location?.search ?? '')
  const hash = new URLSearchParams((globalThis.location?.hash ?? '').replace(/^#/, ''))
  return params.get('error_description') ?? hash.get('error_description') ?? params.get('error') ?? hash.get('error')
}

/** Landing page of the confirmation e-mail link (and of e-mail address changes). */
export default function AuthCallbackPage() {
  const account = useAuthRuntime()
  const error = linkError()

  if (account.status === 'signed-in') return <Navigate to="/budget" replace />
  if (error) {
    return (
      <AuthLayout title="הקישור לא תקין">
        <p className="section-sub">ייתכן שפג תוקפו או שכבר השתמשו בו. אם כבר אישרתם את האימייל, פשוט היכנסו.</p>
        <div className="auth-links"><Link to="/login">לכניסה</Link></div>
      </AuthLayout>
    )
  }
  if (!account.authReady) {
    return <AuthLayout title="מאמתים…"><p role="status"><span className="spinner" aria-hidden="true" /> רק רגע.</p></AuthLayout>
  }
  return (
    <AuthLayout title="האימייל אושר">
      <p className="section-sub">כדי להמשיך, היכנסו עם האימייל והסיסמה (למשל אם פתחתם את הקישור בדפדפן אחר).</p>
      <div className="auth-links"><Link to="/login">לכניסה</Link></div>
    </AuthLayout>
  )
}
