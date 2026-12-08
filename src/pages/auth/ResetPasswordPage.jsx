import { useState } from 'react'
import { Link } from 'react-router'
import { authErrorMessage, NETWORK_MESSAGE, validateEmail } from '../../account/authErrors.js'
import Icon from '../../components/Icon.jsx'
import { isIosHomeScreenApp } from '../../lib/installPrompt.js'
import AuthLayout from './AuthLayout.jsx'
import TextField from './TextField.jsx'
import { useAuthRuntime } from './useAuthRuntime.js'

/** Requests a reset link. The answer never reveals whether the address has an account. */
export default function ResetPasswordPage() {
  const account = useAuthRuntime()
  const [email, setEmail] = useState(account.user?.email ?? '')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [iosApp] = useState(() => isIosHomeScreenApp())

  async function handleSubmit(e) {
    e.preventDefault()
    const invalid = validateEmail(email)
    if (invalid) { setError(invalid); return }
    setBusy(true)
    setError(null)
    try {
      const runtime = await account.ensureRuntime()
      await runtime.auth.requestPasswordReset(email.trim())
      setSent(true)
    } catch (err) {
      const message = authErrorMessage(err)
      // Only connection and rate-limit problems are shown; anything else looks like success.
      if (message === NETWORK_MESSAGE || err?.status === 429 || /rate/i.test(err?.code ?? '')) setError(message)
      else setSent(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout kicker="שחזור סיסמה" title="שכחתם את הסיסמה?" intro="נשלח קישור לבחירת סיסמה חדשה.">
      {iosApp && (
        <div className="alert alert-info alert-first auth-note" data-testid="ios-app-reset-note">
          <Icon name="info" strokeWidth={2} />
          <p>
            פתחתם את האתר מהאייקון במסך הבית של האייפון. הקישור לאיפוס נפתח ב־Safari, ושם קישור שביקשתם מכאן עלול לא לעבוד.
            לכן פתחו את האתר ב־Safari (<bdi dir="ltr">{globalThis.location?.host}</bdi>), בקשו את הקישור משם ובחרו סיסמה חדשה.
            אחר כך חזרו לכאן והיכנסו עם הסיסמה החדשה.
          </p>
        </div>
      )}
      {sent ? (
        <p className="form-success" role="status">אם יש חשבון לכתובת הזו, שלחנו אליה קישור לבחירת סיסמה חדשה.</p>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <TextField label="אימייל" type="email" dir="ltr" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-gold btn-lg" disabled={busy}>{busy ? 'שולחים…' : 'שליחת קישור'}</button>
        </form>
      )}
      <div className="auth-links"><Link to="/login">חזרה לכניסה</Link><Link to="/privacy">מדיניות הפרטיות</Link></div>
    </AuthLayout>
  )
}
