import { Link } from 'react-router'
import Icon from '../components/Icon.jsx'
import Reveal from '../components/Reveal.jsx'
import SiteFooter from '../components/SiteFooter.jsx'
import BrandIllustration from '../components/BrandIllustration.jsx'
import { Blossom, Heart, Sprig } from '../components/Botanicals.jsx'
import { useAccount } from '../account/accountContext.js'
import { markVisited } from '../lib/visitMarker.js'
import '../components/Hero.css'
import './LandingPage.css'

const LOCAL_NOTE = 'בלי חשבון, הנתונים נשמרים רק בדפדפן הזה ולא מסתנכרנים אוטומטית בין מכשירים.'

/** Only features that exist today; guest management is clearly marked as coming soon. */
const FEATURES = [
  { icon: 'gift', title: 'מחשבון תקציב חכם', text: 'עלות האירוע מול ההכנסה הצפויה מהמתנות — ורואים מיד אם יוצאים ברווח, באיזון או בהפסד.' },
  { icon: 'clock', title: 'מעקב תשלומים ומקדמות', text: 'כמה כבר שילמתם לכל ספק, כמה נשאר לשלם, ומה מצב התשלומים הכולל.' },
  { icon: 'check', title: 'רשימת משימות', text: 'כל מה שצריך לסגור עד החופה, במקום אחד: מוסיפים, מסמנים ומתקדמים.' },
  { icon: 'sparkle', title: 'תרחישי „מה אם”', text: 'משחקים עם מספר האורחים, המתנה הממוצעת ומחיר המנה, ורואים את ההשפעה בזמן אמת.' },
  { icon: 'cloud', title: 'סנכרון בין מכשירים', text: 'עם חשבון, שניכם רואים את אותם הנתונים — מהטלפון ומהמחשב.' },
  { icon: 'download', title: 'גיבוי ושחזור', text: 'קובץ גיבוי בלחיצה, ואפשרות להחזיר גרסה קודמת אם משהו השתנה בטעות.' },
]

/**
 * The public front door: what the product does and two ways in — an account (existing Supabase
 * sign-up / login) or straight into the app without one (existing guest mode, local storage).
 */
export default function LandingPage() {
  const account = useAccount()
  const accountsOn = account.enabled
  const hasAccount = account.status !== 'guest'

  return (
    <div className="app-inner landing">
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero" aria-labelledby="page-title">
          <Reveal className="landing-copy">
            <p className="hero-eyebrow"><Heart />מתחתנים בראש שקט</p>
            <h1 className="landing-title" id="page-title" tabIndex={-1}>
              החתונה שלכם,{' '}
              <span className="hl">
                הכל במקום אחד
                <svg className="swash" viewBox="0 0 200 16" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                  <path d="M3 11 C 45 3, 105 2, 197 9" />
                </svg>
              </span>
            </h1>
            <p className="landing-sub">
              מנהלים את התקציב, התשלומים, המשימות והמתנות הצפויות בקלות — ומתכננים את היום הגדול בראש שקט.
            </p>
            <EntryActions accountsOn={accountsOn} hasAccount={hasAccount} />
          </Reveal>

          <Reveal as="figure" className="landing-art">
            <div className="landing-art-frame">
              <BrandIllustration priority />
            </div>
            <Sprig className="sprig landing-sprig-a" />
            <Sprig className="sprig landing-sprig-b" />
            <Blossom className="landing-blossom" />
          </Reveal>
        </section>

        <section className="landing-section" aria-labelledby="features-title">
          <div className="landing-section-head">
            <p className="card-kicker">מה יש כאן</p>
            <h2 id="features-title">כל מה שצריך כדי לתכנן בראש שקט</h2>
          </div>
          <ul className="landing-features">
            {FEATURES.map((f) => (
              <li key={f.title} className="landing-feature card">
                <span className="landing-feature-icon" aria-hidden="true"><Icon name={f.icon} strokeWidth={2} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </li>
            ))}
            <li className="landing-feature card is-soon">
              <span className="landing-feature-icon" aria-hidden="true"><Icon name="users" strokeWidth={2} /></span>
              <h3>ניהול אורחים <span className="badge">בקרוב</span></h3>
              <p>רשימת מוזמנים ואישורי הגעה — אנחנו עובדים על זה.</p>
            </li>
          </ul>
        </section>

        <section className="landing-section" aria-labelledby="modes-title">
          <div className="landing-section-head">
            <p className="card-kicker">איך מתחילים</p>
            <h2 id="modes-title">שתי דרכים להתחיל — שתיהן בחינם</h2>
          </div>
          <div className={`landing-modes ${accountsOn ? '' : 'is-single'}`.trim()}>
            {accountsOn && (
              <article className="landing-mode card">
                <h3><Icon name="cloud" strokeWidth={2} />עם חשבון</h3>
                <ul>
                  <li>הנתונים שמורים בחשבון ומסונכרנים בין המכשירים</li>
                  <li>שניכם עובדים על אותה תוכנית</li>
                  <li>אפשר להעביר לחשבון את מה שכבר הזנתם בדפדפן</li>
                </ul>
              </article>
            )}
            <article className="landing-mode card">
              <h3><Icon name="lock" strokeWidth={2} />בלי חשבון</h3>
              <ul>
                <li>מתחילים מיד, בלי מייל ובלי סיסמה</li>
                <li>הנתונים נשמרים רק בדפדפן הזה ולא נשלחים לשום שרת</li>
                <li>אין סנכרון אוטומטי בין מכשירים — אפשר לגבות לקובץ</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="landing-final card" aria-labelledby="final-title">
          <h2 id="final-title">מתחילים לתכנן?</h2>
          <p>שלוש דקות, ויש לכם תמונה ברורה של התקציב.</p>
          <EntryActions accountsOn={accountsOn} hasAccount={hasAccount} compact />
        </section>
      </main>

      <SiteFooter aboutLink={false}>
        <p>התוצאות הן הערכה בלבד ואינן מהוות ייעוץ פיננסי.</p>
      </SiteFooter>
    </div>
  )
}

/** The two entry options. Signed-in couples get a way back into their plan instead of sign-up. */
function EntryActions({ accountsOn, hasAccount, compact = false }) {
  if (hasAccount) {
    return (
      <div className="landing-actions">
        <Link className="btn btn-gold btn-lg" to="/budget">
          המשיכו לתכנון
          <Icon name="arrowLeft" strokeWidth={2} />
        </Link>
        <Link className="btn btn-soft btn-lg" to="/tasks">למשימות שלנו</Link>
      </div>
    )
  }

  const guest = (
    <Link className={`btn btn-lg ${accountsOn ? 'btn-soft' : 'btn-gold'}`} to="/budget" onClick={markVisited}>
      שימוש ללא חשבון
    </Link>
  )

  return (
    <>
      <div className="landing-actions">
        {accountsOn && (
          <Link className="btn btn-gold btn-lg" to="/signup">
            הרשמה / התחברות
            <Icon name="arrowLeft" strokeWidth={2} />
          </Link>
        )}
        {guest}
      </div>
      {accountsOn && (
        <p className="landing-login">כבר יש לכם חשבון? <Link to="/login">התחברות</Link></p>
      )}
      {!compact && <p className="landing-note"><Icon name="info" strokeWidth={2} />{LOCAL_NOTE}</p>}
    </>
  )
}
