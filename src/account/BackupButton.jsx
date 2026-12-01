import { lazy, Suspense, useState } from 'react'
import Icon from '../components/Icon.jsx'

// The dialog (file parsing, previews, restore) loads only when opened.
const BackupDialog = lazy(() => import('./BackupDialog.jsx'))

/** "גיבוי ושחזור" — footer button and dialog, for guests and for accounts alike. */
export default function BackupButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
        <Icon name="download" strokeWidth={2} />
        גיבוי ושחזור
      </button>
      {open && <Suspense fallback={null}><BackupDialog onClose={() => setOpen(false)} /></Suspense>}
    </>
  )
}
