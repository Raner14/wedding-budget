import { useId } from 'react'

/** Labelled text input for the account forms (same look as the calculator fields). */
export default function TextField({ label, error, help, type = 'text', dir, ...props }) {
  const id = useId()
  const describedBy = [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`input-wrap${error ? ' is-invalid' : ''}`}>
        <input id={id} type={type} dir={dir} aria-invalid={error ? 'true' : undefined} aria-describedby={describedBy} {...props} />
      </div>
      {help && <p className="help" id={`${id}-help`}>{help}</p>}
      {error && <p className="error" id={`${id}-error`}><span>{error}</span></p>}
    </div>
  )
}
