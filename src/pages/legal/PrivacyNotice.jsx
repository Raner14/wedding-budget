import { Link } from 'react-router'
import { LEGAL, PRIVACY_PATH, TERMS_PATH } from '../../legal/legalInfo.js'
import './LegalPages.css'

/**
 * The notice shown where personal data is collected for an account (Protection of Privacy Law,
 * section 11): purpose, whether supplying it is mandatory and what happens if not, the controller
 * and how to reach them, who receives it and why, and the rights of access and correction.
 * It is information, not a consent checkbox: nothing here is used for marketing or profiling.
 */
export default function PrivacyNotice() {
  return (
    <aside className="privacy-notice" aria-labelledby="privacy-notice-title" data-testid="privacy-notice">
      <h2 id="privacy-notice-title">מה עושים עם הפרטים</h2>
      <ul>
        <li>השמות מוצגים לכם באתר, והמייל משמש לכניסה, לאימות החשבון ולאיפוס סיסמה. הם נשמרים בחשבון, יחד עם התכנון שלכם, כדי שתוכלו לעבוד מכל מכשיר. לא נשתמש בהם לשיווק.</li>
        <li>אין חובה לפי חוק למסור את הפרטים. בלי שמות, מייל וסיסמה אי אפשר לפתוח חשבון, אבל אפשר להמשיך להשתמש באתר בלי חשבון. התמונה היא רשות.</li>
        <li>האחראי על המידע הוא {LEGAL.controller}, מפעיל האתר. המידע נשמר אצל ספק התשתית Supabase, בשרתים באירלנד, רק לצורך הפעלת השירות. מיילי המערכת נשלחים דרך Google Gmail, שמקבלת לשם כך את כתובת המייל.</li>
        <li>
          לפי חוק הגנת הפרטיות יש לכם זכות לעיין במידע ולבקש לתקן אותו. אפשר גם למחוק את החשבון בכל עת. לפניות:{' '}
          <a href={`mailto:${LEGAL.contactEmail}`}><bdi dir="ltr">{LEGAL.contactEmail}</bdi></a>
        </li>
      </ul>
      <p>
        הפרטים המלאים ב<Link to={PRIVACY_PATH}>מדיניות הפרטיות</Link> וב<Link to={TERMS_PATH}>תנאי השימוש</Link>.
      </p>
    </aside>
  )
}
