import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import Icon from '../../components/Icon.jsx'
import BackupButton from '../../account/BackupButton.jsx'
import PhotoPicker from '../../account/PhotoPicker.jsx'
import SaveStatus from '../../account/SaveStatus.jsx'
import { authErrorMessage, validateEmail } from '../../account/authErrors.js'
import { cleanName, coupleNames, MAX_NAME_LENGTH } from '../../account/coupleName.js'
import { LEGAL, PRIVACY_PATH } from '../../legal/legalInfo.js'
import AuthLayout from './AuthLayout.jsx'
import TextField from './TextField.jsx'
import { useAuthRuntime } from './useAuthRuntime.js'

const DELETE_WORD = 'מחיקה'

export default function AccountPage() {
  const account = useAuthRuntime()
  if (account.status === 'guest' && account.exitReason) return <Navigate to="/budget" replace />
  if (account.status === 'guest' && account.authReady !== false) return <Navigate to="/login" replace />
  if (account.status !== 'signed-in' || !account.wedding) {
    return <AuthLayout title="החשבון שלנו"><p role="status"><span className="spinner" aria-hidden="true" /> טוענים…</p></AuthLayout>
  }
  return <AccountSettings key={account.wedding.id} account={account} />
}

function AccountSettings({ account }) {
  const navigate = useNavigate()
  return (
    <AuthLayout wide kicker="החשבון שלנו" title={coupleNames(account.wedding) || 'החשבון שלנו'} intro={<SaveStatus />}>
      <NamesSection account={account} />
      <PhotoSection account={account} />
      <LoginSection account={account} />
      <section className="auth-section">
        <h2>גיבוי ושחזור</h2>
        <p>הורדת כל הנתונים כקובץ, או שחזור מקובץ גיבוי.</p>
        <BackupButton />
      </section>
      <PrivacySection />
      <SignOutSection account={account} onDone={() => navigate('/budget')} />
      <DeleteSection account={account} onDone={() => navigate('/budget', { replace: true })} />
    </AuthLayout>
  )
}

function NamesSection({ account }) {
  const [names, setNames] = useState({ partner1: account.wedding.partner1_name, partner2: account.wedding.partner2_name })
  const [state, setState] = useState(null)

  async function save(e) {
    e.preventDefault()
    setState('saving')
    try {
      await account.updateWedding({ partner1_name: cleanName(names.partner1), partner2_name: cleanName(names.partner2) })
      setState('saved')
    } catch {
      setState('error')
    }
  }

  return (
    <section className="auth-section">
      <h2>השמות שלנו</h2>
      <p>כך נכתוב בראש האתר: „החתונה של …”.</p>
      <form className="auth-form" onSubmit={save}>
        <div className="two-col">
          <TextField label="שם ראשון" maxLength={MAX_NAME_LENGTH} value={names.partner1} onChange={(e) => setNames((n) => ({ ...n, partner1: e.target.value }))} />
          <TextField label="שם שני" maxLength={MAX_NAME_LENGTH} value={names.partner2} onChange={(e) => setNames((n) => ({ ...n, partner2: e.target.value }))} />
        </div>
        {state === 'saved' && <p className="form-success" role="status">נשמר.</p>}
        {state === 'error' && <p className="form-error" role="alert">לא הצלחנו לשמור. בדקו את החיבור ונסו שוב.</p>}
        <button type="submit" className="btn btn-soft" disabled={state === 'saving'}>שמירת השמות</button>
      </form>
    </section>
  )
}

function PhotoSection({ account }) {
  const [photo, setPhoto] = useState(null)
  const [state, setState] = useState(null)

  async function upload() {
    setState('saving')
    try {
      await account.setPhoto(photo)
      setPhoto(null)
      setState('saved')
    } catch {
      setState('error')
    }
  }

  async function remove() {
    if (!window.confirm('להסיר את התמונה?')) return
    setState('saving')
    try {
      await account.setPhoto(null)
      setState('removed')
    } catch {
      setState('error')
    }
  }

  return (
    <section className="auth-section">
      <h2>התמונה שלנו</h2>
      <p>התמונה פרטית: רק מי שמחובר לחשבון שלכם רואה אותה. העלאתה היא רשות, ואפשר להסיר אותה בכל עת. <Link to={PRIVACY_PATH}>פרטים במדיניות הפרטיות</Link>.</p>
      <PhotoPicker value={photo} onChange={setPhoto} currentUrl={account.photoUrl} disabled={state === 'saving'} />
      <div className="modal-actions">
        {photo && <button type="button" className="btn btn-gold" disabled={state === 'saving'} onClick={upload}>{state === 'saving' ? 'מעלים…' : 'שמירת התמונה'}</button>}
        {!photo && account.wedding.photo_path && (
          <button type="button" className="btn btn-ghost" disabled={state === 'saving'} onClick={remove}>
            <Icon name="trash" strokeWidth={2} />
            הסרת התמונה
          </button>
        )}
      </div>
      {state === 'saved' && <p className="form-success" role="status">התמונה נשמרה.</p>}
      {state === 'removed' && <p className="form-success" role="status">התמונה הוסרה.</p>}
      {state === 'error' && <p className="form-error" role="alert">לא הצלחנו לשמור את התמונה. נסו שוב.</p>}
    </section>
  )
}

function LoginSection({ account }) {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  async function changeEmail(e) {
    e.preventDefault()
    const invalid = validateEmail(email)
    if (invalid) { setMessage({ error: invalid }); return }
    setBusy(true)
    try {
      await account.runtime.auth.updateEmail(email.trim())
      setMessage({ ok: 'שלחנו מיילים לאישור לשתי הכתובות. השינוי ייכנס לתוקף אחרי האישור.' })
      setEmail('')
    } catch (err) {
      setMessage({ error: authErrorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  async function sendPasswordLink() {
    setBusy(true)
    try {
      await account.runtime.auth.requestPasswordReset(account.user.email)
      setMessage({ ok: 'שלחנו לאימייל שלכם קישור לבחירת סיסמה חדשה.' })
    } catch (err) {
      setMessage({ error: authErrorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="auth-section">
      <h2>פרטי התחברות</h2>
      <p>מחוברים בתור <bdi dir="ltr">{account.user.email}</bdi>. המייל משמש רק לכניסה ולמיילי המערכת (אימות ואיפוס סיסמה).</p>
      <form className="auth-form" onSubmit={changeEmail} noValidate>
        <TextField label="אימייל חדש" type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="modal-actions">
          <button type="submit" className="btn btn-soft" disabled={busy}>שינוי אימייל</button>
          <button type="button" className="btn btn-soft" disabled={busy} onClick={sendPasswordLink}>שינוי סיסמה (נשלח קישור)</button>
        </div>
      </form>
      {message?.ok && <p className="form-success" role="status">{message.ok}</p>}
      {message?.error && <p className="form-error" role="alert">{message.error}</p>}
    </section>
  )
}

function PrivacySection() {
  return (
    <section className="auth-section">
      <h2>הפרטיות שלכם</h2>
      <p>
        כאן אפשר לצפות בפרטים, לתקן אותם, להוריד את כל הנתונים ולמחוק את החשבון. לבקשות נוספות, או אם אין לכם גישה לחשבון,
        כתבו ל־<a href={`mailto:${LEGAL.contactEmail}`}><bdi dir="ltr">{LEGAL.contactEmail}</bdi></a>.{' '}
        <Link to={PRIVACY_PATH}>מדיניות הפרטיות</Link>
      </p>
    </section>
  )
}

function SignOutSection({ account, onDone }) {
  const [unsaved, setUnsaved] = useState(false)
  const [busy, setBusy] = useState(false)

  async function signOut() {
    setBusy(true)
    const result = await account.requestSignOut()
    setBusy(false)
    if (result.ok) onDone()
    else setUnsaved(true)
  }

  return (
    <section className="auth-section">
      <h2>יציאה</h2>
      <p>ביציאה, הנתונים נשארים בחשבון. בדפדפן הזה יוצגו שוב הנתונים המקומיים, אם יש.</p>
      {unsaved && (
        <div className="alert alert-warn" role="alert">
          <Icon name="warning" strokeWidth={2} />
          <div>
            <p>יש שינויים שעוד לא נשמרו בחשבון. אם תצאו, הם יישמרו במכשיר הזה ויעלו בכניסה הבאה.</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-soft" onClick={async () => { await account.finishSignOut(); onDone() }}>לצאת בכל זאת</button>
              <button type="button" className="btn btn-ghost" onClick={signOut}>לנסות לשמור שוב</button>
            </div>
          </div>
        </div>
      )}
      <button type="button" className="btn btn-soft" disabled={busy} onClick={signOut}>
        <Icon name="logout" strokeWidth={2} />
        {busy ? 'שומרים ויוצאים…' : 'יציאה מהחשבון'}
      </button>
    </section>
  )
}

function DeleteSection({ account, onDone }) {
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await account.deleteAccount()
      onDone()
    } catch {
      setError('המחיקה לא הצליחה. בדקו את החיבור ונסו שוב.')
      setBusy(false)
    }
  }

  return (
    <section className="auth-section is-danger">
      <h2>מחיקת החשבון</h2>
      <p>
        מוחק לצמיתות את החשבון, התקציב, המשימות והתמונה מהשרת. אי אפשר לבטל את המחיקה, ולכן כדאי להוריד קודם קובץ גיבוי.
        העותקים שנשמרו בדפדפן הזה עבור החשבון יימחקו גם הם. קבצי גיבוי שהורדתם נשארים אצלכם.
      </p>
      {open ? (
        <div className="auth-form">
          <TextField label={`כדי לאשר, כתבו „${DELETE_WORD}”`} value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="btn btn-danger" disabled={word.trim() !== DELETE_WORD || busy} onClick={remove}>
              {busy ? 'מוחקים…' : 'מחיקת החשבון לצמיתות'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setOpen(false)}>ביטול</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
          <Icon name="trash" strokeWidth={2} />
          מחיקת החשבון…
        </button>
      )}
    </section>
  )
}
