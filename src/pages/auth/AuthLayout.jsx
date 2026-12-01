import { Blossom } from '../../components/Botanicals.jsx'
import './AuthPages.css'

/** Shared frame for the account pages, in the site's card language. */
export default function AuthLayout({ kicker, title, intro, children, wide = false }) {
  return (
    <div className="app-inner">
      <main id="main-content" tabIndex={-1} className={`auth-page${wide ? ' is-wide' : ''}`}>
        <section className="card auth-card" aria-labelledby="page-title">
          <div className="ornament" aria-hidden="true"><Blossom /></div>
          {kicker && <p className="kicker">{kicker}</p>}
          <h1 id="page-title" className="section-title" tabIndex={-1}>{title}</h1>
          {intro && <p className="section-sub">{intro}</p>}
          {children}
        </section>
      </main>
    </div>
  )
}
