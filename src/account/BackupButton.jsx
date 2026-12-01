import { useState } from 'react'
import Icon from '../components/Icon.jsx'
import Modal from '../components/Modal.jsx'
import { backupFileName, createBackup, downloadText, readBackupFile, summarizeBudget, summarizeTasks } from '../data/backup.js'
import { loadRestorePoint, saveRestorePoint } from '../data/restorePoint.js'
import { useAccount } from './accountContext.js'
import { currentDocs, replaceDocs } from './currentDocs.js'

const REASONS = { restore: 'לפני שחזור מגיבוי', import: 'לפני העברת נתוני הדפדפן', reset: 'לפני "התחל מחדש"', undo: 'לפני החזרת הגרסה הקודמת' }

function replaceError(err) {
  if (err?.kind === 'stale') return 'הנתונים בחשבון השתנו ממכשיר אחר בדיוק עכשיו. בדקו את המצב ונסו שוב.'
  if (err?.kind === 'conflict') return 'יש שינויים מתנגשים שצריך לפתור קודם.'
  if (err?.kind === 'network' || err?.kind === 'offline') return 'אין חיבור לחשבון כרגע. נסו שוב כשהחיבור יחזור.'
  return 'השחזור לא הצליח. הנתונים הנוכחיים לא השתנו.'
}

const formatDate = (iso) => (iso ? new Date(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '')

/** "גיבוי ושחזור" — footer button and dialog, for guests and for accounts alike. */
export default function BackupButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
        <Icon name="download" strokeWidth={2} />
        גיבוי ושחזור
      </button>
      {open && <BackupDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function BackupDialog({ onClose }) {
  const account = useAccount()
  const userId = account.status === 'signed-in' ? account.user?.id ?? null : null
  const [preview, setPreview] = useState(null) // parsed backup awaiting confirmation
  const [include, setInclude] = useState({ budget: true, tasks: true })
  const [confirming, setConfirming] = useState(null) // 'file' | 'undo'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const [restorePoint, setRestorePoint] = useState(() => loadRestorePoint(userId))

  function handleDownload() {
    downloadText(createBackup(currentDocs(account)), backupFileName())
    setDone('קובץ הגיבוי ירד למכשיר. שמרו אותו במקום בטוח.')
  }

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    setError(null)
    setDone(null)
    if (!file) return
    const result = await readBackupFile(file)
    if ('error' in result) { setError(result.error); setPreview(null); return }
    setPreview(result)
    setInclude({ budget: Boolean(result.budget), tasks: Boolean(result.tasks) })
    setConfirming(null)
  }

  /** Applies docs after saving the current state as the restore point (never lost). */
  async function apply(docs, reason) {
    setBusy(true)
    setError(null)
    const current = currentDocs(account)
    saveRestorePoint(userId, current, reason)
    const replace = replaceDocs(account)
    try {
      if (docs.budget) await replace.budget(docs.budget)
      if (docs.tasks) await replace.tasks(docs.tasks)
      setRestorePoint(loadRestorePoint(userId))
      setPreview(null)
      setConfirming(null)
      setDone('השחזור הושלם. הגרסה הקודמת נשמרה, ואפשר להחזיר אותה מכאן.')
    } catch (err) {
      setError(replaceError(err))
    } finally {
      setBusy(false)
    }
  }

  const selected = preview && { budget: include.budget ? preview.budget : null, tasks: include.tasks ? preview.tasks : null }
  const current = currentDocs(account)

  return (
    <Modal
      title="גיבוי ושחזור"
      onClose={busy ? undefined : onClose}
      description="קובץ הגיבוי כולל רק את התקציב והמשימות, בלי אימייל, סיסמה או פרטי התחברות."
    >
      <div className="modal-section">
        <h3>הורדת גיבוי</h3>
        <p>שומרים עותק של כל הנתונים כקובץ JSON במכשיר.</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-soft" onClick={handleDownload} data-autofocus>
            <Icon name="download" strokeWidth={2} />
            הורדת קובץ גיבוי
          </button>
        </div>
      </div>

      <div className="modal-section">
        <h3>שחזור מקובץ</h3>
        <p>בוחרים קובץ גיבוי, רואים מה יש בו, ורק אחרי אישור הנתונים מוחלפים.</p>
        <label className="btn btn-soft file-btn">
          <Icon name="upload" strokeWidth={2} />
          בחירת קובץ גיבוי
          <input type="file" accept="application/json,.json" onChange={handleFile} aria-label="בחירת קובץ גיבוי" />
        </label>

        {preview && (
          <div className="backup-preview" data-testid="backup-preview">
            {preview.exportedAt && <p>גיבוי מתאריך {formatDate(preview.exportedAt)}</p>}
            {preview.budget && (
              <label className="modal-choice">
                <input type="checkbox" checked={include.budget} onChange={(e) => setInclude((s) => ({ ...s, budget: e.target.checked }))} />
                <span>תקציב: {summarizeBudget(preview.budget)}<small>במקום: {summarizeBudget(current.budget)}</small></span>
              </label>
            )}
            {preview.tasks && (
              <label className="modal-choice">
                <input type="checkbox" checked={include.tasks} onChange={(e) => setInclude((s) => ({ ...s, tasks: e.target.checked }))} />
                <span>משימות: {summarizeTasks(preview.tasks)}<small>במקום: {summarizeTasks(current.tasks)}</small></span>
              </label>
            )}
            {confirming === 'file' ? (
              <div className="alert alert-warn" role="alert">
                <Icon name="warning" strokeWidth={2} />
                <div>
                  <p>הנתונים הנוכחיים שסימנתם יוחלפו. עותק שלהם יישמר ותוכלו להחזיר אותו.</p>
                  <div className="modal-actions">
                    <button type="button" className="btn btn-gold" disabled={busy} onClick={() => apply(selected, 'restore')}>כן, לשחזר</button>
                    <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setConfirming(null)}>ביטול</button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="modal-actions">
                <button type="button" className="btn btn-gold" disabled={!include.budget && !include.tasks} onClick={() => setConfirming('file')}>
                  שחזור הנתונים שסימנתי
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)}>ביטול</button>
              </div>
            )}
          </div>
        )}
      </div>

      {restorePoint && (
        <div className="modal-section">
          <h3>הגרסה הקודמת</h3>
          <p>
            נשמרה {REASONS[restorePoint.reason] ?? ''}{restorePoint.at ? `, ${formatDate(restorePoint.at)}` : ''}.
            {restorePoint.budget && ` תקציב: ${summarizeBudget(restorePoint.budget)}.`}
            {restorePoint.tasks && ` משימות: ${summarizeTasks(restorePoint.tasks)}.`}
          </p>
          {confirming === 'undo' ? (
            <div className="modal-actions">
              <button type="button" className="btn btn-gold" disabled={busy} onClick={() => apply(restorePoint, 'undo')}>כן, להחזיר</button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setConfirming(null)}>ביטול</button>
            </div>
          ) : (
            <div className="modal-actions">
              <button type="button" className="btn btn-soft" onClick={() => setConfirming('undo')}>
                <Icon name="refresh" strokeWidth={2} />
                החזרת הגרסה הקודמת
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      {done && <p className="form-success" role="status">{done}</p>}
    </Modal>
  )
}
