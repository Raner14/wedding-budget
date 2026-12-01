import { useState } from 'react'
import { Link } from 'react-router'
import Icon from '../components/Icon.jsx'
import Modal from '../components/Modal.jsx'
import { summarizeBudget, summarizeTasks } from '../data/backup.js'
import { isEmptyDoc } from '../data/docs.js'
import { saveRestorePoint } from '../data/restorePoint.js'
import { useAccount, useEngineSnapshot } from './accountContext.js'
import { describeConflict } from './conflictText.js'
import { currentDocs } from './currentDocs.js'
import { mergeTaskLists } from './importPlan.js'

/** Dialogs and notices that belong to the account as a whole, not to one page. */
export default function AccountOverlays() {
  const account = useAccount()
  if (!account.enabled || account.status !== 'signed-in') return null
  return (
    <>
      <PhotoNotice account={account} />
      {account.importOffer && <ImportDialog account={account} offer={account.importOffer} />}
      {!account.importOffer && account.engines && <ConflictDialogs engines={account.engines} />}
    </>
  )
}

function PhotoNotice({ account }) {
  if (!account.photoNotice) return null
  const text = account.photoNotice === 'reselect'
    ? 'בחרתם תמונה בהרשמה, אבל לא הצלחנו לשחזר אותה בדפדפן הזה. בחרו אותה שוב בהגדרות החשבון.'
    : 'לא הצלחנו להעלות את התמונה שבחרתם בהרשמה. אפשר לנסות שוב בהגדרות החשבון.'
  return (
    <div className="account-notice" role="status">
      <div className="alert alert-info">
        <Icon name="image" strokeWidth={2} />
        <p>{text} <Link to="/account">להגדרות החשבון</Link></p>
        <button type="button" className="icon-btn" aria-label="סגירת ההודעה" onClick={account.dismissPhotoNotice}>
          <Icon name="close" strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}

// ── Conflicts ─────────────────────────────────────────────────────────────────

function ConflictDialogs({ engines }) {
  const budget = useEngineSnapshot(engines.budget)
  const tasks = useEngineSnapshot(engines.tasks)
  const [hidden, setHidden] = useState(null) // the conflict set the user postponed
  const pending = [
    budget?.conflict && { engine: engines.budget, conflict: budget.conflict, what: 'בתקציב' },
    tasks?.conflict && { engine: engines.tasks, conflict: tasks.conflict, what: 'במשימות' },
  ].filter(Boolean)
  const first = pending.find((p) => p.conflict !== hidden)
  if (!first) {
    if (pending.length === 0) return null
    return (
      <div className="account-notice">
        <div className="alert alert-warn" role="alert">
          <Icon name="warning" strokeWidth={2} />
          <p>יש שינויים מתנגשים שמחכים להחלטה שלכם. עד אז השמירה לחשבון מושהית (השינויים שמורים במכשיר).</p>
          <button type="button" className="btn btn-soft" onClick={() => setHidden(null)}>לפתרון</button>
        </div>
      </div>
    )
  }
  return <ConflictDialog key={first.engine.kind} {...first} onLater={() => setHidden(first.conflict)} />
}

function ConflictDialog({ engine, conflict, what, onLater }) {
  const [choices, setChoices] = useState({})
  const [error, setError] = useState(null)
  const items = conflict.conflicts
  const complete = items.every((c) => choices[c.id])

  const chooseAll = (side) => setChoices(Object.fromEntries(items.map((c) => [c.id, side])))

  async function save(all) {
    const final = all ?? choices
    try {
      await engine.resolveConflict(final)
    } catch {
      setError('לא הצלחנו לשמור. ההחלטות נשמרו במכשיר וננסה שוב.')
    }
  }

  return (
    <Modal
      wide
      title={`שינויים מתנגשים ${what}`}
      description="אותם פרטים שונו גם במכשיר הזה וגם במכשיר אחר. שתי הגרסאות שמורות — בחרו מה להשאיר בכל פריט. שינויים שלא התנגשו כבר שולבו."
      onClose={onLater}
    >
      <ul className="conflict-list">
        {items.map((c) => {
          const text = describeConflict(c)
          return (
            <li key={c.id} className="modal-section">
              <h3>{text.title}</h3>
              <fieldset className="conflict-options">
                <legend className="sr-only">{text.title}</legend>
                <label className="modal-choice">
                  <input type="radio" name={c.id} checked={choices[c.id] === 'local'} onChange={() => setChoices((s) => ({ ...s, [c.id]: 'local' }))} />
                  <span>במכשיר הזה: <bdi>{text.local}</bdi></span>
                </label>
                <label className="modal-choice">
                  <input type="radio" name={c.id} checked={choices[c.id] === 'remote'} onChange={() => setChoices((s) => ({ ...s, [c.id]: 'remote' }))} />
                  <span>בחשבון (ממכשיר אחר): <bdi>{text.remote}</bdi></span>
                </label>
              </fieldset>
            </li>
          )
        })}
      </ul>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn btn-gold" disabled={!complete} onClick={() => save()}>שמירת הבחירות</button>
        <button type="button" className="btn btn-soft" onClick={() => chooseAll('local')}>הכול מהמכשיר הזה</button>
        <button type="button" className="btn btn-soft" onClick={() => chooseAll('remote')}>הכול מהחשבון</button>
        <button type="button" className="btn btn-ghost" onClick={onLater}>אחר כך</button>
      </div>
    </Modal>
  )
}

// ── Guest data → account ──────────────────────────────────────────────────────

function ImportDialog({ account, offer }) {
  const engines = account.engines
  const cloud = { budget: engines.budget.getSnapshot().doc, tasks: engines.tasks.getSnapshot().doc }
  const cloudEmpty = { budget: isEmptyDoc('budget', cloud.budget), tasks: isEmptyDoc('tasks', cloud.tasks) }
  const [plan, setPlan] = useState(() => ({
    budget: offer.kinds.includes('budget') ? (cloudEmpty.budget ? 'import' : 'keep') : 'keep',
    tasks: offer.kinds.includes('tasks') ? (cloudEmpty.tasks ? 'import' : 'merge') : 'keep',
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)

  async function apply() {
    setBusy(true)
    setError(null)
    try {
      const willChange = plan.budget !== 'keep' || plan.tasks !== 'keep'
      if (willChange) saveRestorePoint(account.user.id, currentDocs(account), 'import')
      if (plan.budget === 'import' || plan.budget === 'replace') await engines.budget.replaceWith(offer.guest.budget, { keepBackup: true })
      if (plan.tasks === 'import' || plan.tasks === 'replace') await engines.tasks.replaceWith(offer.guest.tasks, { keepBackup: true })
      if (plan.tasks === 'merge') await engines.tasks.replaceWith(mergeTaskLists(cloud.tasks, offer.guest.tasks), { keepBackup: true })
      setDone(true)
    } catch (err) {
      setError(err?.kind === 'stale'
        ? 'הנתונים בחשבון השתנו בדיוק עכשיו ממכשיר אחר. בדקו את הבחירות ונסו שוב.'
        : 'ההעברה לא הושלמה, ולא שינינו את הנתונים בדפדפן. אפשר לנסות שוב.')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <Modal title="הכול מוכן" onClose={() => account.finishImport(true)}>
        <p className="form-success" role="status">הנתונים נשמרו בחשבון ונבדקו. העותק בדפדפן הזה נשאר כמו שהיה, כגיבוי.</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-gold" data-autofocus onClick={() => account.finishImport(true)}>מעולה</button>
        </div>
      </Modal>
    )
  }

  const option = (kind, value, label, hint) => (
    <label className="modal-choice">
      <input type="radio" name={`import-${kind}`} checked={plan[kind] === value} onChange={() => setPlan((p) => ({ ...p, [kind]: value }))} />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
  )

  return (
    <Modal
      title="מצאנו נתונים בדפדפן הזה"
      description="אפשר להעביר אותם לחשבון כדי שיהיו זמינים בכל מכשיר. שום דבר לא יוחלף בלי שתבחרו, והעותק בדפדפן נשאר כגיבוי."
      onClose={busy ? undefined : () => account.finishImport(false)}
    >
      {offer.kinds.includes('budget') && (
        <div className="modal-section">
          <h3>תקציב</h3>
          <p>בדפדפן: {summarizeBudget(offer.guest.budget)}</p>
          {cloudEmpty.budget ? (
            <>
              {option('budget', 'import', 'להעביר את התקציב לחשבון')}
              {option('budget', 'keep', 'לא להעביר')}
            </>
          ) : (
            <>
              <p>בחשבון: {summarizeBudget(cloud.budget)}</p>
              {option('budget', 'keep', 'להשאיר את התקציב שבחשבון (מומלץ)')}
              {option('budget', 'replace', 'להחליף בתקציב מהדפדפן', 'התקציב שבחשבון יישמר כגרסה קודמת שאפשר להחזיר')}
            </>
          )}
        </div>
      )}
      {offer.kinds.includes('tasks') && (
        <div className="modal-section">
          <h3>משימות</h3>
          <p>בדפדפן: {summarizeTasks(offer.guest.tasks)}</p>
          {cloudEmpty.tasks ? (
            <>
              {option('tasks', 'import', 'להעביר את המשימות לחשבון')}
              {option('tasks', 'keep', 'לא להעביר')}
            </>
          ) : (
            <>
              <p>בחשבון: {summarizeTasks(cloud.tasks)}</p>
              {option('tasks', 'merge', 'לאחד (להוסיף לחשבון משימות שאין בו)')}
              {option('tasks', 'keep', 'להשאיר רק את המשימות שבחשבון')}
              {option('tasks', 'replace', 'להחליף במשימות מהדפדפן', 'הרשימה שבחשבון תישמר כגרסה קודמת')}
            </>
          )}
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn btn-gold" disabled={busy} onClick={apply} data-autofocus>
          {busy ? 'שומרים…' : 'המשך'}
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => account.finishImport(true)}>לא להעביר כלום</button>
      </div>
    </Modal>
  )
}
