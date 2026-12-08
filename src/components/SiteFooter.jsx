import { Link } from 'react-router'
import { Heart, Rings } from './Botanicals.jsx'
import { PRIVACY_PATH, TERMS_PATH } from '../legal/legalInfo.js'
import './SiteFooter.css'

/**
 * Shared footer: ornament and signature, plus page-specific content (disclaimers, actions).
 * @param {{ children?: React.ReactNode, aboutLink?: boolean }} props
 *   `aboutLink` shows the way back to the public landing page (/welcome never redirects).
 *   The privacy policy and terms of use are linked from every page that has the footer.
 */
export default function SiteFooter({ children, aboutLink = true }) {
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
    </footer>
  )
}
