import { Link } from 'react-router'
import { Heart, Rings } from './Botanicals.jsx'
import './SiteFooter.css'

/**
 * Shared footer: ornament and signature, plus page-specific content (disclaimers, actions).
 * @param {{ children?: React.ReactNode, aboutLink?: boolean }} props
 *   `aboutLink` shows the way back to the public landing page (/welcome never redirects).
 */
export default function SiteFooter({ children, aboutLink = true }) {
  return (
    <footer className="site-footer">
      <div className="ornament" aria-hidden="true"><Rings className="footer-rings" /></div>
      <p className="footer-sign"><Heart />נבנה באהבה, לזוגות שמתחתנים</p>
      {children}
      {aboutLink && <p className="footer-about"><Link to="/welcome">על מתחתנים בראש שקט</Link></p>}
    </footer>
  )
}
