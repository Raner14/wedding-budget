import { useEffect, useState } from 'react'
import Icon from '../components/Icon.jsx'
import { useSyncStatus } from './accountContext.js'

const TEXT = {
  loading: 'טוען…',
  saving: 'שומר…',
  saved: 'נשמר בחשבון',
  offline: 'אין חיבור · השינויים שמורים במכשיר',
  auth: 'צריך להתחבר מחדש כדי לשמור',
  error: 'השמירה נכשלה',
  conflict: 'יש שינויים מתנגשים',
  unsupported: 'יש גרסה חדשה של האתר — רעננו את הדף',
}
const ICON = { offline: 'cloudOff', auth: 'cloudOff', error: 'warning', conflict: 'warning', unsupported: 'warning' }
const MERGED_NOTICE_MS = 8000

/**
 * Cloud-save indicator for a signed-in couple.
 * @param {{ onRetry?: () => void, onOpenConflict?: () => void, compact?: boolean }} props
 */
export default function SaveStatus({ onRetry, onOpenConflict, compact = false }) {
  const sync = useSyncStatus()
  const lastMergedAt = sync?.lastMergedAt ?? null
  const [expiredMerge, setExpiredMerge] = useState(null)
  useEffect(() => {
    if (!lastMergedAt) return undefined
    const timer = setTimeout(() => setExpiredMerge(lastMergedAt), MERGED_NOTICE_MS)
    return () => clearTimeout(timer)
  }, [lastMergedAt])
  if (!sync) return null
  const merged = sync.status === 'saved' && lastMergedAt && lastMergedAt !== expiredMerge
  const text = merged ? 'נשמר · כולל שינויים ממכשיר אחר' : TEXT[sync.status]
  return (
    <span className={`save-status is-${sync.status}${compact ? ' is-compact' : ''}`} data-testid="save-status">
      <span role="status" aria-live="polite" className="save-status-text">
        <Icon name={ICON[sync.status] ?? 'cloud'} strokeWidth={2} />
        <span className={compact ? 'sr-only' : undefined}>{text}</span>
      </span>
      {sync.status === 'error' && onRetry && (
        <button type="button" className="link-btn" onClick={onRetry}>לנסות שוב</button>
      )}
      {sync.status === 'conflict' && onOpenConflict && (
        <button type="button" className="link-btn" onClick={onOpenConflict}>לפתרון</button>
      )}
    </span>
  )
}
