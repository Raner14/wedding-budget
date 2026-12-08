import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router'
import { Heart, Rings } from './Botanicals.jsx'
import { PRIVACY_PATH, TERMS_PATH } from '../legal/legalInfo.js'
import { isStandalone } from '../lib/installPrompt.js'
import './SiteFooter.css'

// Install help loads only when asked for.
const InstallDialog = lazy(() => import('./InstallDialog.jsx'))

/**
 * Shared footer: ornament and signature, plus page-specific content (disclaimers, actions).
 * @param {{ children?: React.ReactNode, aboutLink?: boolean }} props
 *   `aboutLink` shows the way back to the public landing page (/welcome never redirects).
 *   The privacy policy and terms of use are linked from every page that has the footer.
 *   "הוספה למסך הבית" opens optional install help; it is hidden inside the installed app.
 */
export default function SiteFooter({ children, aboutLink = true }) {
  const [installOpen, setInstallOpen] = useState(false)
  const [installed] = useState(() => isStandalone())
  return (
    <footer className="site-footer">
      <div className="ornament" aria-hidden="true"><Rings className="footer-rings" /></div>
      <p className="footer-sign"><Heart />נבנה באהבה, לזוגות שמתחתנים</p>
      {children}
      {aboutLink && <p className="footer-about"><Link to="/welcome">על מתחתנים בראש שקט</Link></p>}
      <p className="footer-legal">
        <Link to={PRIVACY_PATH}>מדיניות הפרטיות</Link>
        <span aria-hidden="true"> · </span>
        <Link to={TERMS_PATH}>תנאי השימוש</Link>
      </p>
      {!installed && (
        <p className="footer-install">
          <button type="button" className="link-btn" onClick={() => setInstallOpen(true)}>הוספה למסך הבית</button>
        </p>
      )}
      {installOpen && <Suspense fallback={null}><InstallDialog onClose={() => setInstallOpen(false)} /></Suspense>}
    </footer>
  )
}
