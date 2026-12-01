import { useEffect, useId, useRef, useState } from 'react'
import Icon from '../components/Icon.jsx'
import { preparePhoto } from './photo.js'

/**
 * Optional couple photo: choose, see it at once, replace or remove. The file is resized and
 * re-encoded in the browser (no metadata) before anything is stored or uploaded.
 *
 * @param {{ value: { blob: Blob } | null, onChange: (prepared: object | null) => void, currentUrl?: string | null, disabled?: boolean }} props
 */
export default function PhotoPicker({ value, onChange, currentUrl = null, disabled = false }) {
  const inputId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [preview, setPreview] = useState(null) // { blob, url } — an object URL for the chosen photo
  const urls = useRef([])

  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  function showPreview(blob) {
    const url = URL.createObjectURL(blob)
    urls.current.push(url)
    setPreview({ blob, url })
  }

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const prepared = await preparePhoto(file)
      showPreview(prepared.blob)
      onChange(prepared)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const previewUrl = value?.blob && preview?.blob === value.blob ? preview.url : null
  const shown = value?.blob ? previewUrl : currentUrl
  return (
    <div className="photo-picker">
      <div className="photo-picker-frame">
        {shown ? <img src={shown} alt="תצוגה מקדימה של התמונה שבחרתם" data-testid="photo-preview" /> : <Icon name="image" />}
      </div>
      <div className="photo-picker-actions">
        <label className={`btn btn-soft file-btn${disabled || busy ? ' is-disabled' : ''}`} htmlFor={inputId}>
          <Icon name="upload" strokeWidth={2} />
          {busy ? 'מעבדים את התמונה…' : shown ? 'החלפת התמונה' : 'בחירת תמונה'}
          <input id={inputId} type="file" accept="image/*" disabled={disabled || busy} onChange={handleFile} aria-label="בחירת תמונה של הזוג" />
        </label>
        {value?.blob && (
          <button type="button" className="btn btn-ghost" disabled={disabled} onClick={() => onChange(null)}>ביטול הבחירה</button>
        )}
        <p className="help">תמונה אופקית נראית הכי טוב. אנחנו מקטינים אותה ומוחקים ממנה מידע כמו מיקום.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </div>
  )
}
