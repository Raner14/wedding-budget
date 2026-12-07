import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import Icon from '../components/Icon.jsx'
import Modal from '../components/Modal.jsx'
import { useAccount } from './accountContext.js'
import { coupleNames } from './coupleName.js'
import { currentDocs } from './currentDocs.js'
import SaveStatus from './SaveStatus.jsx'

/** The account corner of the navigation: "כניסה" for guests, the couple's menu when signed in. */
export default function AccountMenu() {
  const account = useAccount()
  if (!account.enabled) return null
  if (account.status === 'guest') {
    return (
      <NavLink to="/login" className="nav-link account-login" aria-label="כניסה לחשבון">
        <Icon name="user" strokeWidth={2} />
        <span className="account-login-text">כניסה</span>
      </NavLink>
    )
  }
  if (account.status === 'loading') return <span className="account-chip is-loading" aria-label="טוען את החשבון"><span className="spinner" aria-hidden="true" /></span>
  return <SignedInMenu account={account} />
}

function SignedInMenu({ account }) {
  const [open, setOpen] = useState(false)
  const [signOutState, setSignOutState] = useState(null) // null | 'saving' | 'unsaved'
  const menuRef = useRef(null)
  const navigate = useNavigate()
  const names = coupleNames(account.wedding)

  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function signOut() {
    setOpen(false)
    setSignOutState('saving')
    const result = await account.requestSignOut()
    if (result.ok) { setSignOutState(null); navigate('/budget') } else setSignOutState('unsaved')
  }

  async function leaveKeepingChanges() {
    await account.finishSignOut()
    setSignOutState(null)
    navigate('/budget')
  }

  async function downloadAndLeave() {
    const { backupFileName, createBackup, downloadText } = await import('../data/backup.js')
    downloadText(createBackup(currentDocs(account)), backupFileName())
    await leaveKeepingChanges()
  }

  const retrySync = () => { account.engines?.budget.retry(); account.engines?.tasks.retry() }

  return (
    <div className="account-area" ref={menuRef}>
      <SaveStatus compact onRetry={retrySync} />
      <button
        type="button"
        className="account-chip"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`החשבון שלנו${names ? `: ${names}` : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="user" strokeWidth={2} />
        <span className="account-chip-name" aria-hidden="true">{names || 'החשבון שלנו'}</span>
      </button>
      {open && (
        <div className="account-menu card" role="menu">
          <p className="account-menu-head">
            <strong>{names || 'החשבון שלנו'}</strong>
            <span dir="ltr">{account.user?.email}</span>
          </p>
          <SaveStatus onRetry={retrySync} />
          <Link to="/account" role="menuitem" className="account-menu-item" onClick={() => setOpen(false)}>
            <Icon name="edit" strokeWidth={2} />
            הגדרות החשבון
          </Link>
          <Link to="/welcome" role="menuitem" className="account-menu-item" onClick={() => setOpen(false)}>
            <Icon name="info" strokeWidth={2} />
            על מתחתנים בראש שקט
          </Link>
          <button type="button" role="menuitem" className="account-menu-item" onClick={signOut}>
            <Icon name="logout" strokeWidth={2} />
            יציאה
          </button>
        </div>
      )}

      {signOutState === 'saving' && (
        <Modal title="שומרים לפני היציאה…"><p role="status"><span className="spinner" aria-hidden="true" /> רגע, מוודאים שהכול נשמר בחשבון.</p></Modal>
      )}
      {signOutState === 'unsaved' && (
        <Modal
          title="יש שינויים שעוד לא נשמרו בחשבון"
          description="כנראה אין חיבור כרגע, או שיש שינויים מתנגשים. השינויים לא יימחקו — בחרו מה לעשות:"
          onClose={() => setSignOutState(null)}
        >
          <div className="modal-actions modal-actions-column">
            <button type="button" className="btn btn-gold" onClick={leaveKeepingChanges} data-autofocus>
              לצאת ולשמור את השינויים במכשיר הזה
            </button>
            <button type="button" className="btn btn-soft" onClick={downloadAndLeave}>
              <Icon name="download" strokeWidth={2} />
              להוריד קובץ גיבוי ולצאת
            </button>
            <button type="button" className="btn btn-soft" onClick={signOut}>
              <Icon name="refresh" strokeWidth={2} />
              לנסות לשמור שוב
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setSignOutState(null)}>להישאר מחוברים</button>
          </div>
          <p className="card-desc">השינויים שנשמרו במכשיר יעלו לחשבון בכניסה הבאה מהמכשיר הזה.</p>
        </Modal>
      )}
    </div>
  )
}
