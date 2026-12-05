import { useState } from 'react'
import Icon from '../Icon.jsx'
import { formatMoney } from '../../lib/format.js'
import { checkNewPayment, formatWholeInput } from '../../lib/validation.js'

/**
 * "Already paid" input for one obligation (the venue or an expense) plus its payment status.
 *
 * Entry cap: a NEW value above the obligation's current cost is shown with an error and not
 * recorded; leaving the field restores the recorded amount. A recorded payment is never
 * changed when the cost drops later — the status line then reports the overpayment.
 *
 * @param {{
 *   id: string, label: string, accessibleLabel?: string, value: string, onChange: (value: string) => void,
 *   cost: number | null, kind: 'expense' | 'venue', error?: string,
 *   status: { cost: number, paid: number, remaining: number, overpaid: number } | null,
 * }} props
 * `accessibleLabel` names the input more fully than the short visible label (e.g. with the expense name).
 */
export default function PaymentField({ id, label, accessibleLabel, value, onChange, cost, kind, error, status }) {
  /** An entry over the cap that was not recorded: { text, message }. */
  const [draft, setDraft] = useState(null)
  const message = draft?.message ?? error
  const errorId = `${id}-error`
  const statusId = `${id}-status`

  function handleChange(text) {
    const capMessage = checkNewPayment(text, cost, kind)
    if (capMessage) return setDraft({ text, message: capMessage })
    setDraft(null)
    onChange(text)
  }

  function handleBlur() {
    if (draft) return setDraft(null)
    const formatted = formatWholeInput(value)
    if (formatted !== value) onChange(formatted)
  }

  const statusLine = !message && status && statusText(status)
  const describedBy = [message ? errorId : null, statusLine ? statusId : null].filter(Boolean).join(' ') || undefined

  return (
    <div className="pay-field">
      <label htmlFor={id} className="pay-label">{label}</label>
      <div className={`input-wrap${message ? ' is-invalid' : ''}`}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          aria-label={accessibleLabel}
          value={draft ? draft.text : value}
          aria-invalid={message ? 'true' : undefined}
          aria-describedby={describedBy}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={handleBlur}
        />
        <span className="unit" aria-hidden="true">₪</span>
      </div>
      {message && <p className="error" id={errorId}><Icon name="alert" strokeWidth={2} /><span>{message}</span></p>}
      {statusLine && <p className={`pay-status pay-${statusLine.tone}`} id={statusId}>{statusLine.text}</p>}
    </div>
  )
}

/** Short status under a payment field; nothing while nothing was paid. */
function statusText({ cost, paid, remaining, overpaid }) {
  if (paid === 0) return null
  if (overpaid > 0) return { tone: 'over', text: `שולמו ${formatMoney(overpaid)} יותר מהעלות הנוכחית (${formatMoney(cost)}). הסכום שנרשם נשמר כפי שהוא.` }
  if (remaining === 0) return { tone: 'done', text: 'שולם במלואו' }
  return { tone: 'open', text: `נותר לשלם ${formatMoney(remaining)}` }
}
