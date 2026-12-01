import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import './Modal.css'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Accessible modal dialog: labelled, focus moves in and is trapped, Escape closes
 * (when `onClose` is given), focus returns to where it was.
 *
 * @param {{ title: string, description?: React.ReactNode, onClose?: () => void, children: React.ReactNode, wide?: boolean }} props
 */
export default function Modal({ title, description, onClose, children, wide = false }) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const previous = document.activeElement
    const dialog = dialogRef.current
    ;(dialog.querySelector('[data-autofocus]') ?? dialog.querySelector(FOCUSABLE) ?? dialog).focus()
    return () => previous?.focus?.()
  }, [])

  function handleKeyDown(e) {
    if (e.key === 'Escape' && onClose) {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab') return
    const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
    if (items.length === 0) return
    const [first, last] = [items[0], items[items.length - 1]]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  return createPortal(
    <div className="modal-backdrop">
      <div
        ref={dialogRef}
        className={`modal card${wide ? ' modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className="modal-head">
          <h2 id={titleId} className="card-title">{title}</h2>
          {onClose && (
            <button type="button" className="icon-btn" aria-label="סגירה" onClick={onClose}>
              <Icon name="close" strokeWidth={2} />
            </button>
          )}
        </div>
        {description && <div className="card-desc modal-desc">{description}</div>}
        {children}
      </div>
    </div>,
    document.body,
  )
}
