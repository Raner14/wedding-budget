import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { authErrorMessage, PASSWORD_MIN_LENGTH, validatePassword } from '../../account/authErrors.js'
import AuthLayout from './AuthLayout.jsx'
import TextField from './TextField.jsx'
import { useAuthRuntime } from './useAuthRuntime.js'

/** Reached from the reset e-mail (the link signs the user in for this purpose). */
export default function UpdatePasswordPage() {
  const account = useAuthRuntime()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  if (!account.authReady && account.status !== 'signed-in') {
    return <AuthLayout title="סיסמה חדשה"><p role="status"><span className="spinner" aria-hidden="true" /> בודקים את הקישור…</p></AuthLayout>
  }
  if (account.status !== 'signed-in' && !done) {
    return (
      <AuthLayout title="הקישור לא תקין">
        <p className="section-sub">ייתכן שפג תוקפו או שכבר השתמשו בו. אפשר לבקש קישור חדש.</p>
        <div className="auth-links"><Link to="/reset-password">לבקשת קישור חדש</Link></div>
      </AuthLayout>
    )
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const invalid = validatePassword(password)
    if (invalid) { setError(invalid); return }
    if (password !== confirm) { setError('הסיסמאות לא זהות.'); return }
    setBusy(true)
    setError(null)
    try {
      const runtime = await account.ensureRuntime()
      await runtime.auth.updatePassword(password)
      account.clearRecovery?.()
      setDone(true)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthLayout title="הסיסמה עודכנה">
        <p className="form-success" role="status">מעכשיו נכנסים עם הסיסמה החדשה.</p>
        <button type="button" className="btn btn-gold" onClick={() => navigate('/budget')}>לדף הבית</button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout kicker="שחזור סיסמה" title="בחירת סיסמה חדשה">
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <TextField label="סיסמה חדשה" type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} help={`לפחות ${PASSWORD_MIN_LENGTH} תווים, עם אותיות וגם ספרות.`} />
        <TextField label="שוב, לאימות" type="password" dir="ltr" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-gold btn-lg" disabled={busy}>{busy ? 'שומרים…' : 'שמירת הסיסמה'}</button>
      </form>
    </AuthLayout>
  )
}
