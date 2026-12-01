import Icon from './Icon.jsx'

const FAILED = {
  network: 'לא הצלחנו להתחבר לחשבון. בדקו את החיבור לאינטרנט.',
  offline: 'לא הצלחנו להתחבר לחשבון. בדקו את החיבור לאינטרנט.',
  auth: 'החיבור לחשבון פג. היכנסו שוב.',
  unsupported: 'הנתונים בחשבון נשמרו בגרסה חדשה יותר של האתר. רעננו את הדף כדי לטעון אותה.',
}

/**
 * Loading / failed state of a page's document (only in an account — guest data is always local).
 * @param {{ state: { status: 'loading' } | { status: 'failed', reason?: string, retry: () => void }, what: string }} props
 */
export default function DocumentState({ state, what }) {
  if (state.status === 'loading') {
    return (
      <section className="card document-state" aria-busy="true">
        <p role="status"><span className="spinner" aria-hidden="true" />טוענים את {what} שלכם…</p>
      </section>
    )
  }
  return (
    <section className="card document-state">
      <div className="alert alert-warn alert-first" role="alert">
        <Icon name="warning" strokeWidth={2} />
        <p>{FAILED[state.reason] ?? 'לא הצלחנו לטעון את הנתונים מהחשבון.'}</p>
      </div>
      <button type="button" className="btn btn-soft" onClick={() => state.retry()}>
        <Icon name="refresh" strokeWidth={2} />
        לנסות שוב
      </button>
    </section>
  )
}
