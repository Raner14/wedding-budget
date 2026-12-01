import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { authErrorMessage, PASSWORD_MIN_LENGTH, validateEmail, validatePassword } from '../../account/authErrors.js'
import { cleanName, MAX_NAME_LENGTH } from '../../account/coupleName.js'
import { clearPendingPhoto, savePendingPhoto } from '../../account/pendingPhoto.js'
import PhotoPicker from '../../account/PhotoPicker.jsx'
import AuthLayout from './AuthLayout.jsx'
import TextField from './TextField.jsx'
import { useAuthRuntime } from './useAuthRuntime.js'

export default function SignupPage() {
  const account = useAuthRuntime()
  const navigate = useNavigate()
  const [form, setForm] = useState({ partner1: '', partner2: '', email: '', password: '' })
  const [photo, setPhoto] = useState(null)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(null)
  const [resent, setResent] = useState(false)

  if (account.status === 'signed-in' && !busy) return <Navigate to="/" replace />

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  function validate() {
    const next = {}
    if (!cleanName(form.partner1)) next.partner1 = 'מה השם?'
    if (!cleanName(form.partner2)) next.partner2 = 'מה השם?'
    const emailError = validateEmail(form.email)
    if (emailError) next.email = emailError
    const passwordError = validatePassword(form.password)
    if (passwordError) next.password = passwordError
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    if (!validate()) return
    setBusy(true)
    const email = form.email.trim()
    // The photo can be uploaded only after the e-mail is verified and the couple signs in:
    // keep it in this browser (IndexedDB) until then.
    const keptPhoto = photo ? await savePendingPhoto(photo.blob, email) : null
    try {
      const runtime = await account.ensureRuntime()
      const { needsConfirmation } = await runtime.auth.signUp({
        email, password: form.password, partner1: cleanName(form.partner1), partner2: cleanName(form.partner2),
      })
      if (needsConfirmation) {
        setSent({ email, keptPhoto })
        setBusy(false)
      } else {
        navigate('/', { replace: true })
      }
    } catch (err) {
      if (photo) await clearPendingPhoto()
      setError(authErrorMessage(err))
      setBusy(false)
    }
  }

  async function resend() {
    try {
      const runtime = await account.ensureRuntime()
      await runtime.auth.resendConfirmation(sent.email)
      setResent(true)
    } catch (err) {
      setError(authErrorMessage(err))
    }
  }

  if (sent) {
    return (
      <AuthLayout kicker="כמעט סיימנו" title="בדקו את תיבת המייל">
        <p className="section-sub">
          שלחנו מייל אימות אל <bdi dir="ltr">{sent.email}</bdi>. לחצו על הקישור שבמייל, ואז היכנסו לחשבון.
        </p>
        {sent.keptPhoto === true && <p className="form-success">התמונה שבחרתם תעלה אוטומטית בכניסה הראשונה מהדפדפן הזה.</p>}
        {sent.keptPhoto === false && <p className="form-error">לא הצלחנו לשמור את התמונה בדפדפן. תוכלו להוסיף אותה אחרי הכניסה, בהגדרות החשבון.</p>}
        <p className="auth-note">לא הגיע? בדקו בתיקיית הספאם, או שלחו שוב.</p>
        {resent ? <p className="form-success" role="status">שלחנו שוב.</p> : <button type="button" className="btn btn-soft" onClick={resend}>שליחה חוזרת</button>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="auth-links"><Link to="/login">לכניסה</Link></div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      wide
      kicker="החשבון שלנו"
      title="יצירת חשבון לזוג"
      intro="חשבון אחד משותף לשניכם: התקציב והמשימות נשמרים בענן וזמינים מכל מכשיר. אפשר גם להמשיך בלי חשבון."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="two-col">
          <TextField label="השם שלך" autoComplete="given-name" maxLength={MAX_NAME_LENGTH} value={form.partner1} onChange={set('partner1')} error={errors.partner1} placeholder="למשל רן" />
          <TextField label="השם של בן/בת הזוג" maxLength={MAX_NAME_LENGTH} value={form.partner2} onChange={set('partner2')} error={errors.partner2} placeholder="למשל עדי" />
        </div>
        <TextField label="אימייל" type="email" dir="ltr" autoComplete="email" inputMode="email" value={form.email} onChange={set('email')} error={errors.email} help="משמש לכניסה ולשחזור סיסמה. לא נשלח ספאם." />
        <TextField
          label="סיסמה" type="password" dir="ltr" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password}
          help={`לפחות ${PASSWORD_MIN_LENGTH} תווים, עם אותיות וגם ספרות.`}
        />
        <fieldset className="field photo-fieldset">
          <legend>תמונה של הזוג (לא חובה)</legend>
          <PhotoPicker value={photo} onChange={setPhoto} disabled={busy} />
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-gold btn-lg" disabled={busy}>{busy ? 'יוצרים את החשבון…' : 'יצירת חשבון'}</button>
      </form>
      <div className="auth-links">
        <span>כבר יש לכם חשבון? <Link to="/login">לכניסה</Link></span>
      </div>
    </AuthLayout>
  )
}
