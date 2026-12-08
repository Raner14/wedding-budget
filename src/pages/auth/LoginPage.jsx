import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { authErrorMessage, validateEmail } from '../../account/authErrors.js'
import AuthLayout from './AuthLayout.jsx'
import TextField from './TextField.jsx'
import { useAuthRuntime } from './useAuthRuntime.js'

export default function LoginPage() {
  const account = useAuthRuntime()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [resent, setResent] = useState(false)

  if (account.status === 'signed-in' && !busy) return <Navigate to="/budget" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setResent(false)
    if (validateEmail(email) || password === '') {
      setError('יש להזין אימייל וסיסמה.')
      return
    }
    setBusy(true)
    try {
      const runtime = await account.ensureRuntime()
      await runtime.auth.signIn({ email: email.trim(), password })
      navigate('/budget', { replace: true })
    } catch (err) {
      setUnconfirmed(err?.code === 'email_not_confirmed' || /not confirmed/i.test(err?.message ?? ''))
      setError(authErrorMessage(err))
      setBusy(false)
    }
  }

  async function resend() {
    try {
      const runtime = await account.ensureRuntime()
      await runtime.auth.resendConfirmation(email.trim())
      setResent(true)
      setError(null)
    } catch (err) {
      setError(authErrorMessage(err))
    }
  }

  return (
    <AuthLayout kicker="החשבון שלנו" title="כניסה" intro="נכנסים כדי לראות את התקציב והמשימות שלכם מכל מכשיר.">
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <TextField label="אימייל" type="email" dir="ltr" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextField label="סיסמה" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="form-error" role="alert">{error}</p>}
        {unconfirmed && !resent && <button type="button" className="btn btn-soft" onClick={resend}>שליחה חוזרת של מייל האימות</button>}
        {resent && <p className="form-success" role="status">שלחנו שוב את מייל האימות.</p>}
        <button type="submit" className="btn btn-gold btn-lg" disabled={busy}>{busy ? 'נכנסים…' : 'כניסה'}</button>
      </form>
      <div className="auth-links">
        <Link to="/reset-password">שכחתם את הסיסמה?</Link>
        <span>עוד אין לכם חשבון? <Link to="/signup">ליצירת חשבון</Link></span>
        <Link to="/budget">להמשיך בלי חשבון</Link>
        <Link to="/privacy">מדיניות הפרטיות</Link>
      </div>
    </AuthLayout>
  )
}
